import { atom, read, update } from 'claude-code'
import type { EngineInterface, InstructionFile, Register } from 'claude-code'

import type { ContextCycle, NotesLine } from '../types'
import type { Transcript } from './rawlog'
import {
  addChunk,
  emptyTranscript,
  entryLine,
  erase,
  erasedLine,
  localTime,
  loggedPrompts,
  standingLine,
  withdrawnPrompts,
} from './rawlog'
import { DIM_PART, goalName, rowText } from './row'
import { VERSION } from './version'

// build-memo (T-15): adds the project's notes to the instruction files behind the claudeMd
// context block, the channel CLAUDE.md and its @imports travel in. The engine asks
// `prompt.context` once per conversation and again after /clear and compaction, and a resumed
// thread sends a file again when its text differs. Replaces the SessionStart notes hook, whose
// output was cut to a 2 KB preview past ~10 KB (P-28).
// With the notes it adds a line when one is over its budget (D-085A), and once per compaction cycle
// it tells the agent when the context nears compaction (D-094A): it measures, the agent writes.

/** A note's budget in chars as the engine counts them (JS string length), and what to do over it (D-064A, D-085A, D-124A). */
type Budget = { target: number; ceiling: number; action: string }

/** The notes, in the order they are added. The ceiling is the target + 30 % (D-085A, D-124A). */
const NOTES: readonly { file: string; label: string; budget?: Budget }[] = [
  {
    file: 'GOAL.md',
    label: 'GOAL',
    budget: {
      target: 6000,
      ceiling: 7800,
      action:
        "move the Amendments' [USER] quotes by script to now/log.md, each amendment keeping one line in GOAL " +
        "(A-n · date · what changed → its entry); never cut the user's own sections: with no Amendments to move, " +
        'tell the user at the next GOAL approval (D-123A)',
    },
  },
  {
    file: 'INDEX.md',
    label: 'INDEX',
    budget: {
      target: 5000,
      ceiling: 6500,
      action:
        'move the later Queue items by script to .build-memo/queue.md, INDEX keeping the next ones and one line pointing ' +
        'there (D-102A); if the Queue is not its large part, move other whole items down a tier',
    },
  },
  {
    file: 'NOW.md',
    label: 'NOW',
    budget: {
      target: 10000,
      ceiling: 13000,
      action: 'move settled items into now/ by script (build-memo-protocol.md § now/), NOW.md keeping a one-line gist',
    },
  },
]

/** The over-budget lines go in as one instruction file of their own, apart from the notes' text (D-026A). */
const BUDGET_FILE = '(build-memo) over budget'

/** The line about a repo whose framework is older than this mod: a file of its own too. */
const VERSION_FILE = '(build-memo) framework version'

/** D-094A: at this share of the compaction window the agent is told, once per compaction cycle, to write. */
const CONTEXT_SHARE = 0.7

/** The compaction window is at least this (autoCompactWindow's floor): below its share no window is computed. */
const MIN_WINDOW = 100_000

/**
 * The tools whose calls carry the context line. A `tool.call` hook turns off the move to the
 * background for every tool it matches, so it matches only tools that never go there.
 */
const QUIET_TOOLS = ['Read', 'Edit', 'Write', 'Grep', 'Glob']

/**
 * Where the notes live, and the files that mark the framework as installed: the installer's manifest, or the protocol
 * in its source repo. The second is the framework under its first name (notes): a repo that has not moved yet is read
 * as it is.
 */
const PLACES = [
  { folder: '.build-memo', manifest: '.claude/build-memo-manifest.json', protocol: '.claude/rules/build-memo-protocol.md' },
  { folder: '.notes', manifest: '.claude/notes-manifest.json', protocol: '.claude/rules/notes-protocol.md' },
] as const

/** The project's notes: their folder (its name, its path), the manifest's path and the path separator. */
type Home = { folder: string; dir: string; manifest: string; sep: string }

type Note = (typeof NOTES)[number] & { path: string; content: string }

/** The raw prompt log under .build-memo/.raw/ (D-144A; the raw-log hook's file before it). */
const RAW_FILE = 'prompts.jsonl'

/** `$.fs.read` returns at most 4 MiB a call. */
const CHUNK = 4 * 1024 * 1024

/** Not the user's prompts: a background task's notification, another session's SendMessage delivery. */
const SKIP_ORIGINS: readonly string[] = ['task-notification', 'peer-send-message']

/** A subagent's hand-back as text (the old hook's rule, D-051A): not a prompt. */
const isHandBack = (text: string): boolean =>
  /^\s*<task-notification>/.test(text) || (/^\s*<agent-message[\s>]/.test(text) && text.includes('[Subagent hand-back]'))

/** Transcripts read so far, by path: a prompt reads only what was appended since (a reload starts over). */
const transcripts = new Map<string, Transcript>()

/**
 * The project's notes where the framework is installed; 'foreign' for a `.build-memo/` without it (some other tool's: not
 * ours to read); null without any.
 */
async function findHome($: EngineInterface): Promise<Home | 'foreign' | null> {
  const root = (await $.session.root()).replace(/[\\/]+$/, '')
  const sep = root.includes('\\') ? '\\' : '/'
  const at = (rel: string): string => `${root}${sep}${rel.replace(/\//g, sep)}`
  for (const { folder, manifest, protocol } of PLACES) {
    if (!(await $.fs.exists(at(folder)))) continue
    if ((await $.fs.exists(at(manifest))) || (await $.fs.exists(at(protocol)))) {
      return { folder, dir: at(folder), manifest: at(manifest), sep }
    }
  }
  return (await $.fs.exists(at('.build-memo'))) ? 'foreign' : null
}

/** The transcript at `path`, read on from where the last prompt stopped, 4 MiB a call. */
async function readTranscript($: EngineInterface, path: string): Promise<Transcript> {
  const { size } = await $.fs.stat(path)
  let t = transcripts.get(path)
  if (t === undefined || size < t.size) {
    t = emptyTranscript()
    transcripts.set(path, t)
  }
  while (t.size < size) {
    const length = Math.min(CHUNK, size - t.size)
    addChunk(t, await $.fs.read(path, { offset: t.size, length }))
    t.size += length
  }
  return t
}

/**
 * D-144A: erases the session's prompts a rewind withdrew (against the live conversation's newest
 * row), appends this prompt, and returns the line for the agent when it erased any. The log is
 * rewritten whole on a version check, so another session's write in between is retried, not lost.
 */
async function logPrompt($: EngineInterface, { folder, dir, sep }: Home, text: string): Promise<string | null> {
  const raw = `${dir}${sep}.raw${sep}${RAW_FILE}`
  const session = await $.session.id()
  const info = await $.session.info()
  const id = info.promptId ?? ''
  const newest = await $.session.messages({ last: 1 })
  const leaf = Array.isArray(newest) ? newest.at(-1)?.uuid : undefined
  for (let attempt = 0; attempt < 5; attempt++) {
    const stat = (await $.fs.exists(raw)) ? await $.fs.stat(raw) : undefined
    if (stat !== undefined && stat.size >= CHUNK) throw new Error(`${raw} is over 4 MiB: start a new one`)
    const old = stat === undefined ? '' : await $.fs.read(raw)
    let body = old
    let erased: { line: number; text: string }[] = []
    const ids = leaf === undefined ? [] : loggedPrompts(old, session)
    if (leaf !== undefined && ids.length > 0) {
      const gone = withdrawnPrompts(await readTranscript($, info.transcriptPath), leaf, ids)
      if (gone.size > 0) ({ raw: body, erased } = erase(old, session, gone))
    }
    const line = entryLine(localTime(new Date()), session, id, text)
    body = body === '' ? `${line}\n` : `${body.replace(/\n?$/, '\n')}${line}\n`
    if (stat?.version === undefined && stat !== undefined) {
      await $.fs.write(raw, body)
    } else {
      const done = await $.fs.write(raw, body, { ifVersion: stat?.version ?? 0 })
      if (!done.isSet) continue
    }
    return erased.length > 0 ? erasedLine(`${folder}/.raw/${RAW_FILE}`, erased) : null
  }
  throw new Error(`${raw} kept changing: 5 tries`)
}

/** 12345 → `12,345`. */
const fmt = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** D-085A: nothing up to the target; over it, the file, its size vs target / ceiling, the action and when. */
const budgetLine = (note: Note, folder: string): string | null => {
  const { budget, content } = note
  if (budget === undefined || content.length <= budget.target) return null
  const isOverCeiling = content.length > budget.ceiling
  const over = isOverCeiling
    ? `over its ceiling of ${fmt(budget.ceiling)} (target ${fmt(budget.target)}). Before the next step`
    : `over its target of ${fmt(budget.target)} (ceiling ${fmt(budget.ceiling)}). At the next checkpoint or close-out`
  return `- ${folder}/${note.file} is ${fmt(content.length)} chars, ${over}, ${budget.action.replace('.build-memo/', `${folder}/`)}.`
}

/**
 * The framework version a repo's manifest names, when it is older than this mod's; else null. One mod serves every
 * repo of the machine, so after a skill update each repo is behind until /setup-build-memo runs there. Before 0.7.0 the
 * manifest named a commit, so anything but a number is older. An unreadable manifest says nothing.
 */
const behind = (manifest: string): string | null => {
  let version: unknown
  try {
    version = (JSON.parse(manifest) as { version?: unknown }).version
  } catch {
    return null
  }
  if (typeof version !== 'string') return null
  if (!/^\d+\.\d+\.\d+$/.test(version)) return version
  const [theirs, ours] = [version, VERSION].map(v => v.split('.').map(Number))
  const at = ours.findIndex((n, i) => n !== theirs[i])
  return at >= 0 && theirs[at] < ours[at] ? version : null
}

/** What the agent does about it: the user starts the update, as it can change files of theirs. */
const behindLine = (version: string): string =>
  `- This repo's build-memo framework is ${version}, older than the build-memo mod's ${VERSION}, so a loader line may name a rule ` +
  'this repo does not have yet. Tell the user once: typing /setup-build-memo here updates it.\n'

/** D-094A's line: the context in use vs the compaction window, and what to write now. */
const contextLine = (tokens: number, window: number): string =>
  `build-memo: the context is at ${Math.floor((tokens / window) * 100)} % of the compaction window ` +
  `(${fmt(tokens)} of ${fmt(window)} tokens), and a compaction can come mid-step. Write what the next step needs ` +
  'into NOW.md now: a So far line in Current state, details in now/.'

const isSamePath = (a: string, b: string): boolean =>
  a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase()

/** The row drawn under the status line command's output; null draws no row (no notes). */
const line = atom({ plugin: 'build-memo', key: 'line' } as const, null)

/** Whether notes were added at the last context build, and the compaction cycle's context line (D-094A). */
const cycle = atom({ plugin: 'build-memo', key: 'cycle' } as const, { isLoaded: false, isSent: false } as ContextCycle)

/** The notes that exist, in NOTES' order. */
async function readNotes($: EngineInterface, { dir, sep }: Home): Promise<Note[]> {
  const notes: Note[] = []
  for (const note of NOTES) {
    const path = `${dir}${sep}${note.file}`
    if (await $.fs.exists(path)) notes.push({ ...note, path, content: await $.fs.read(path) })
  }
  return notes
}

/** The version a repo's manifest names when it is older than this mod's, else null. */
async function oldFramework($: EngineInterface, { manifest }: Home): Promise<string | null> {
  return (await $.fs.exists(manifest)) ? behind(await $.fs.read(manifest).catch(() => '')) : null
}

/**
 * The row's text: `T-15 · step 2/4 (⏳ 3 waiting for you)` (row.ts), plus a warning only where the user
 * has to know: a note past its ceiling (up to it the agent's own budget line is enough), an old framework.
 */
async function summary($: EngineInterface, { dir, sep }: Home, notes: readonly Note[], old: string | null): Promise<string> {
  const text = (file: string): string => notes.find(n => n.file === file)?.content ?? ''
  const now = text('NOW.md')
  const backlog = `${dir}${sep}loop${sep}backlog.md`
  const hasBacklog = goalName(now) !== null && (await $.fs.exists(backlog))
  return [
    rowText(now, text('INDEX.md'), hasBacklog ? await $.fs.read(backlog).catch(() => '') : ''),
    ...notes
      .filter(n => n.budget !== undefined && n.content.length > n.budget.ceiling)
      .map(n => `⚠ ${n.label} ${fmt(n.content.length)}/${fmt(n.budget?.ceiling ?? 0)} chars`),
    ...(old === null ? [] : [`⚠ framework ${old} < ${VERSION}: /setup-build-memo`]),
  ].join(' · ')
}

/**
 * Draws the row again from the notes on disk, between context builds. Only a row that says the notes
 * were added is touched: NOT LOADED stands until a context build adds them. A failure leaves the row as it is.
 */
async function refresh($: EngineInterface): Promise<void> {
  try {
    const shown = await read($, line)
    if (shown === null || !shown.isLoaded) return
    const home = await findHome($)
    if (home === null || home === 'foreign') return
    const text = await summary($, home, await readNotes($, home), await oldFramework($, home))
    if (text !== shown.text) await update($, line, () => loaded(text))
  } catch (error) {
    $.ui.log(`build-memo: the row was not refreshed: ${errorText(error)}`)
  }
}

const isNotesPath = (path: string): boolean => /(^|[\\/])\.(build-memo|notes)[\\/]/.test(path)

const loaded = (text: string): NotesLine => ({ text, isLoaded: true })
const failed = (why: string): NotesLine => ({ text: `NOT LOADED · ${why}`.slice(0, 200), isLoaded: false })

/** The engine's errors are not always `Error` instances: take any `message` it carries. */
const errorText = (error: unknown): string => {
  const message = typeof error === 'object' && error !== null ? (error as { message?: unknown }).message : undefined
  return typeof message === 'string' && message !== '' ? message : String(error)
}

export const register: Register = on => {
  on('prompt.context', async ($, e, next) => {
    const result = await next(e)
    // Each context build (startup, /clear, compaction) starts a compaction cycle; notes added → isLoaded.
    await update($, cycle, () => ({ isLoaded: false, isSent: false }))

    const home = await findHome($)
    if (home === null) {
      await update($, line, () => null)
      return result
    }
    if (home === 'foreign') {
      await update($, line, () => failed('.build-memo/ found, build-memo framework not installed (no .claude/build-memo-manifest.json)'))
      return result
    }

    const { folder, dir, sep } = home
    const notes = await readNotes($, home)
    if (notes.length === 0) {
      await update($, line, () => failed(`${folder}/ holds no GOAL.md, INDEX.md or NOW.md`))
      return result
    }

    // Left out of the answer, the files that went down stand; undefined in both, a hook above
    // rewrote the claudeMd text and the files behind it are unknown, so none can be added.
    const below = result.instructionFiles ?? e.instructionFiles
    if (below === undefined) {
      await update($, line, () => failed('another hook rewrote the claudeMd block'))
      return result
    }

    const added: InstructionFile[] = notes
      .filter(n => !below.some(f => isSamePath(f.path, n.path)))
      .map(({ path, content }) => ({ path, kind: 'project', content }))
    const over = notes.map(n => budgetLine(n, folder)).filter((l): l is string => l !== null)
    if (over.length > 0) {
      added.push({ path: `${dir}${sep}${BUDGET_FILE}`, kind: 'project', content: `${over.join('\n')}\n` })
    }
    const old = await oldFramework($, home)
    if (old !== null) added.push({ path: `${dir}${sep}${VERSION_FILE}`, kind: 'project', content: behindLine(old) })
    const text = await summary($, home, notes, old)
    await update($, line, () => loaded(text))
    await update($, cycle, () => ({ isLoaded: true, isSent: false }))
    return { ...result, instructionFiles: [...below, ...added] }
  }).catch(async ($, e, next) => {
    await update($, line, () => failed(errorText(next.error)))
    return next(e)
  })

  // D-094A: once per compaction cycle, past CONTEXT_SHARE of the compaction window, a line after a
  // quiet tool's result tells the main loop to write. A subagent's calls (agentId) are skipped: the
  // figures are the main loop's. Nothing here may fail the call: any error leaves the result as is.
  on('tool.call', { tool: QUIET_TOOLS }, async ($, e, next) => {
    const result = await next(e)
    if ((e.tool === 'Edit' || e.tool === 'Write') && isNotesPath(e.file_path)) await refresh($)
    try {
      if (e.agentId !== undefined || result.deny !== undefined) return result
      const state = await read($, cycle)
      if (!state.isLoaded || state.isSent) return result
      const { context } = await $.session.usage()
      const tokens = context.tokens
      if (tokens === undefined || tokens < CONTEXT_SHARE * MIN_WINDOW) return result
      // The compaction window (autoCompactWindow, else the model's), computed locally once per cycle.
      const window =
        state.window ??
        (await $.session.usage({ breakdown: 'summary' })).context.breakdown?.rawMaxTokens ??
        context.window
      if (tokens < CONTEXT_SHARE * window) {
        if (state.window === undefined) await update($, cycle, s => ({ ...s, window }))
        return result
      }
      await update($, cycle, s => ({ ...s, isSent: true, window }))
      return { ...result, context: [...(result.context ?? []), contextLine(tokens, window)] }
    } catch {
      return result
    }
  })

  // D-144A, D-147A: each prompt of the user's is logged to .build-memo/.raw/ (a withdrawn one erased) and
  // carries INDEX's standing instructions. A failure here never stops the prompt: it is logged.
  on('prompt.submit', async ($, e, next) => {
    if (e.isMeta || e.command !== undefined || SKIP_ORIGINS.includes(e.origin.kind) || isHandBack(e.text)) return next(e)
    const context: string[] = []
    try {
      const home = await findHome($)
      if (home !== null && home !== 'foreign') {
        const erased = await logPrompt($, home, e.text)
        if (erased !== null) context.push(erased)
        const index = `${home.dir}${home.sep}INDEX.md`
        const standing = (await $.fs.exists(index)) ? standingLine(await $.fs.read(index)) : null
        if (standing !== null) context.push(standing)
      }
    } catch (error) {
      $.ui.log(`build-memo: the raw log failed: ${errorText(error)}`)
    }
    return next(context.length > 0 ? { ...e, context: [...(e.context ?? []), ...context] } : e)
  }).catch(($, e, next) => next(e)) // fail open: the prompt goes in whatever this hook did

  // The row follows the notes: after an Edit or Write under .build-memo/ (above) and at the end of every
  // turn, a subagent's too, which also catches what a shell command wrote. The model never sees it.
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    await refresh($)
    return result
  })

  // The row goes UNDER the status line command's rows (model, limits, ctx): `⏵⏵ T-15 · step 2/4
  // (⏳ 3 waiting for you)`, yellow with the waiting part dim (gray, as the command's rows); red `⏵⏵ NOT LOADED · <why>` when the notes were not added. No row
  // after the first prompt = the mod is off or broken.
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const notes = await read($, line)
    if (notes === null || e.props.maxRows < 1) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {await next(e)}
        <Text>
          {`⏵⏵ ${notes.text}`.split(DIM_PART).map(part =>
            DIM_PART.test(part) ? <Text dimColor>{part}</Text> : <Text color={notes.isLoaded ? 'warning' : 'error'}>{part}</Text>,
          )}
        </Text>
      </Box>
    )
  })
}
