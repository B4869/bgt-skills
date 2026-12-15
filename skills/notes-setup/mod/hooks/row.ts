// The row's parts (T-37), read from the notes' own text, so no one writes anything for it:
//   `T-15 · step 2/4 (⏳ 3 waiting for you)`, and in a loop's run `ledger-cli · 7/12 tickets (⏳ …)`.
// A part the notes do not hold is left out.

/** The body of the first `## <heading>…` section, up to the next one; '' without it. */
const section = (text: string, heading: string): string => {
  const lines = text.split(/\r?\n/)
  const start = lines.findIndex(l => l.startsWith(`## ${heading}`))
  if (start < 0) return ''
  const rest = lines.slice(start + 1)
  const end = rest.findIndex(l => l.startsWith('## '))
  return (end < 0 ? rest : rest.slice(0, end)).join('\n')
}

/** The running goal's name, from the Manager's status line `Status: goal <name> · <phase> · …`; else null. */
export const goalName = (now: string): string | null => /^Status: goal (\S+) ·(?! CLOSED)/m.exec(now)?.[1] ?? null

/** `step 2/4`: the numbered Plan item marked `← CURRENT`, and how many items there are; null with none marked. */
export const step = (now: string): string | null => {
  let items = 0
  let current = 0
  for (const line of section(now, 'Plan').split('\n')) {
    if (/^\d+[.)] /.test(line)) items += 1
    if (line.includes('← CURRENT')) current = items
  }
  return current > 0 ? `step ${current}/${items}` : null
}

/** `7/12 tickets`: the backlog's ticket lines (`- T-x … — <status> · …`) that are done, of all; null with none. */
export const tickets = (backlog: string): string | null => {
  const lines = section(backlog, 'Plan').split('\n').filter(l => /^- T-\d/.test(l))
  const done = lines.filter(l => / — done\b/.test(l)).length
  return lines.length > 0 ? `${done}/${lines.length} tickets` : null
}

/** INDEX's items that wait on the user. */
export const waiting = (index: string): number =>
  section(index, 'Waiting for the user').split('\n').filter(l => l.startsWith('- ')).length

/** The part of a row's text drawn dim, as the status line command's rows are; a split by it keeps it. */
export const DIM_PART = /( \(⏳ \d+ waiting for you\))/

/** The row's text from the notes; `backlog` only while a goal runs. */
export const rowText = (now: string, index: string, backlog: string): string => {
  const goal = goalName(now)
  const count = waiting(index)
  const work = [
    goal ?? now.split('\n', 1)[0]?.match(/\bT-\d+\b/)?.[0] ?? 'no ticket',
    (goal === null ? null : tickets(backlog)) ?? step(now),
  ]
    .filter(part => part !== null)
    .join(' · ')
  return count > 0 ? `${work} (⏳ ${count} waiting for you)` : work
}
