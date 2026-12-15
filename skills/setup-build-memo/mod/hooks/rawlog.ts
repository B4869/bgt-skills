// The raw prompt log's pure part (D-144A, D-147A): which logged prompts a rewind withdrew, the log's
// lines, and INDEX's standing instructions. No engine calls here: register.tsx reads and writes.

/** One transcript row: its parent (logicalParentUuid across a compaction) and its prompt's id. */
type Row = { parent: string | null; promptId: string | null }

/**
 * A transcript read so far: rows by uuid, each prompt's first user row, the bytes read, and the
 * line cut at the last chunk's end. Transcripts only grow, so a later read goes on from `size`.
 */
export type Transcript = { rows: Map<string, Row>; prompts: Map<string, string>; size: number; tail: string }

export const emptyTranscript = (): Transcript => ({ rows: new Map(), prompts: new Map(), size: 0, tail: '' })

/** Adds the next chunk of a transcript's text; a line the chunk cut waits in `tail` for the next. */
export function addChunk(t: Transcript, text: string): void {
  const lines = (t.tail + text).split('\n')
  t.tail = lines.pop() ?? ''
  for (const line of lines) {
    if (!line.includes('"uuid"')) continue
    let e: Record<string, unknown>
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
    if (typeof e.uuid !== 'string' || e.isSidechain === true) continue
    const parent = (e.parentUuid ?? e.logicalParentUuid ?? null) as string | null
    const promptId = typeof e.promptId === 'string' ? e.promptId : null
    t.rows.set(e.uuid, { parent, promptId })
    if (e.type === 'user' && promptId !== null && !t.prompts.has(promptId)) t.prompts.set(promptId, e.uuid)
  }
}

type Walk = { end: 'root' | 'cycle' | 'broken' | 'hit'; seen: Set<string> }

/** Up the parent links from `from`: to a root, a loop (a compaction's re-parenting), a missing row, or `stop`. */
function walk(rows: ReadonlyMap<string, Row>, from: string, stop?: (uuid: string) => boolean): Walk {
  const seen = new Set<string>()
  let at: string | null = from
  while (at !== null) {
    const row = rows.get(at)
    if (row === undefined) return { end: 'broken', seen }
    if (seen.has(at)) return { end: 'cycle', seen }
    if (stop?.(at)) return { end: 'hit', seen }
    seen.add(at)
    at = row.parent
  }
  return { end: 'root', seen }
}

/**
 * The prompts of `ids` a rewind withdrew, against the live conversation's newest row `leaf`.
 * Withdrawn only with fork evidence: the prompt's own ancestors reach the live chain, or both
 * walks end at a true root (a rewind to the first prompt). A loop, a missing row or a prompt
 * the transcript lacks proves nothing: left alone.
 */
export function withdrawnPrompts(t: Transcript, leaf: string, ids: Iterable<string>): Set<string> {
  const out = new Set<string>()
  if (!t.rows.has(leaf)) return out
  const live = walk(t.rows, leaf)
  const livePrompts = new Set<string>()
  for (const uuid of live.seen) {
    const id = t.rows.get(uuid)?.promptId
    if (id) livePrompts.add(id)
  }
  for (const id of ids) {
    const first = t.prompts.get(id)
    if (livePrompts.has(id) || first === undefined) continue
    const own = walk(t.rows, first, uuid => live.seen.has(uuid))
    if (own.end === 'hit' || (own.end === 'root' && live.end === 'root')) out.add(id)
  }
  return out
}

/** A raw-log line as read: the new shape (D-144A) or the hook's (`hook` = its whole payload). */
type Entry = {
  withdrawn?: number
  ts?: string
  session_id?: string
  prompt_id?: string
  prompt?: string
  hook?: { session_id?: string; prompt_id?: string; prompt?: string }
}

const parse = (line: string): Entry | null => {
  try {
    const e = JSON.parse(line)
    return typeof e === 'object' && e !== null ? e : null
  } catch {
    return null
  }
}

/** A live entry's session, prompt id and text; null for a stub or a line that is not an entry. */
const fields = (e: Entry): { session: string; id: string; text: string } | null => {
  if (e.withdrawn === 1) return null
  const session = e.session_id ?? e.hook?.session_id
  const id = e.prompt_id ?? e.hook?.prompt_id
  if (session === undefined || id === undefined) return null
  return { session, id, text: e.prompt ?? e.hook?.prompt ?? '' }
}

/** The prompt ids the log holds, not erased, for one session. */
export function loggedPrompts(raw: string, session: string): string[] {
  const ids: string[] = []
  for (const line of raw.split('\n')) {
    if (!line.includes(session)) continue
    const f = fields(parse(line) ?? {})
    if (f?.session === session) ids.push(f.id)
  }
  return ids
}

export type Erased = { line: number; text: string }

/**
 * The log with each withdrawn prompt of `session` erased to a stub `{"withdrawn":1,"ts","prompt_id"}`,
 * on its own line so the line numbers notes cite stay; and what was erased (1-based line, its text).
 */
export function erase(raw: string, session: string, withdrawn: ReadonlySet<string>): { raw: string; erased: Erased[] } {
  const erased: Erased[] = []
  const lines = raw.split('\n').map((line, i) => {
    if (!line.includes(session)) return line
    const e = parse(line)
    const f = e && fields(e)
    if (f === null || f === undefined || f.session !== session || !withdrawn.has(f.id)) return line
    erased.push({ line: i + 1, text: f.text })
    return JSON.stringify({ withdrawn: 1, ts: e?.ts ?? '', prompt_id: f.id })
  })
  return { raw: lines.join('\n'), erased }
}

/** The new entry's line (D-144A: P8 (a)), without its line break. */
export const entryLine = (ts: string, session: string, id: string, prompt: string): string =>
  JSON.stringify({ withdrawn: 0, ts, session_id: session, prompt_id: id, prompt })

/** `2026-12-14T16:02:21+0700`, the local time as the hook wrote it. */
export function localTime(d: Date): string {
  const pad = (n: number) => String(Math.abs(n)).padStart(2, '0')
  const off = -d.getTimezoneOffset()
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  return `${date}T${time}${off < 0 ? '-' : '+'}${pad(Math.trunc(off / 60))}${pad(off % 60)}`
}

/** What the agent reads when prompts were erased (D-144A). */
export function erasedLine(file: string, erased: readonly Erased[]): string {
  const which = erased
    .map(x => `line ${x.line} ("${x.text.replace(/\s+/g, ' ').slice(0, 60)}${x.text.length > 60 ? '…' : ''}")`)
    .join(', ')
  return (
    `build-memo: ${file} ${which} ${erased.length > 1 ? 'were' : 'was'} withdrawn by a rewind; its text is ` +
    'erased. Notes written from it are void: fix them (git -C .build-memo diff), and do not record the answer to this ' +
    'prompt twice.'
  )
}

/** D-147A: the cap on the standing instructions repeated with each prompt. */
const STANDING_CAP = 600

/** INDEX's `## Standing instructions` bullets as the agent reads them with each prompt; null when none. */
export function standingLine(index: string): string | null {
  const start = index.search(/^## Standing instructions\b/m)
  if (start < 0) return null
  const body = index.slice(start).split('\n').slice(1)
  const end = body.findIndex(l => l.startsWith('## '))
  const bullets = (end < 0 ? body : body.slice(0, end)).filter(l => /^\s*- /.test(l))
  if (bullets.length === 0) return null
  let text = 'Standing instructions (the user\'s, INDEX):'
  for (const b of bullets) {
    if (text.length + 1 + b.length > STANDING_CAP) return `${text}\n(more: INDEX § Standing instructions)`
    text += `\n${b}`
  }
  return text
}
