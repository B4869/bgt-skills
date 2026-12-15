# build-memo (Claude Code mod)

Adds the project's notes — `.build-memo/GOAL.md` (if present), `.build-memo/INDEX.md`, `.build-memo/NOW.md` — to the
instruction files behind the `claudeMd` context block, the same channel as CLAUDE.md and its `@imports`.
The engine builds that block at startup, after `/clear` and after compaction, and a resumed session sends a
file again when its text changed. Replaces the SessionStart notes hook, whose output was cut to a 2 KB
preview past ~10 KB (P-28 in `.build-memo/INDEX.md`). The files are sent whole, with no size limit of their own.

- Hooks (`hooks/register.tsx`): `prompt.context` adds the notes; `tool.call` adds the context line and, with `turn.complete`, refreshes the row; `ui.render` on
  `StatusLine` draws the row; `prompt.submit` keeps the raw prompt log (below).
- Raw prompt log (D-144A…D-147A; logic in `hooks/rawlog.ts`): each prompt the user typed (no commands, meta rows,
  task notifications or subagent hand-backs) is appended to `.build-memo/.raw/prompts.jsonl` as
  `{"withdrawn":0,"ts","session_id","prompt_id","prompt"}`. At the same prompt it walks the session's transcript
  from the live conversation's newest row: a logged prompt of this session off that chain, whose own chain meets it
  (a fork), was withdrawn by a rewind → its line becomes `{"withdrawn":1,"ts","prompt_id"}` and the prompt's context
  says so. A cycle or a broken link proves nothing: the entry stays. The context also carries INDEX's
  `## Standing instructions` (cap 600 chars). Any failure is logged and the prompt goes on (fail open).
  Tests: `node tools/rawlog-test/test.mjs` (fixtures), `node tools/rawlog-test/replay.mjs [--erase]` (over this
  machine's transcripts; `--erase` cleans a log written before the mod).
  Root = the session's project root; no `.build-memo/` → nothing. A `.build-memo/` counts only where the build-memo framework is
  installed (`.claude/build-memo-manifest.json`, written by the setup-build-memo skill) or in its source repo
  (`.claude/rules/build-memo-protocol.md`); otherwise nothing is added and the row says NOT LOADED (not installed).
  A repo still under the framework's first name (`.notes/` with `.claude/notes-manifest.json` or
  `.claude/rules/notes-protocol.md`) is read as it is, until it is moved.
- Status row, drawn UNDER the status line command's rows (model, limits, ctx) — the "it works" signal: no row
  after the first prompt = the mod is off or broken. Its parts come from the notes' own text (`hooks/row.ts`), so the
  agent writes nothing for it, and the model never sees it:
  - `⏵⏵ T-15 · step 2/4 (⏳ 3 waiting for you)`, yellow, the waiting part dim (gray): NOW.md's title id (`no ticket` without one) · the Plan item
    marked `← CURRENT`, of all · INDEX's lines under Waiting for the user. A part with nothing to show is left out.
  - in a loop's run (NOW.md's `Status: goal <name> · …`): `⏵⏵ ledger-cli · 7/12 tickets (…)`, from loop/backlog.md
  - with it, only when the user has to know: `⚠ NOW 13,412/13,000 chars` (past a ceiling), `⚠ framework …`
  - `⏵⏵ NOT LOADED · <why>`, red: the notes were not added; fix the mod before working on.
  It is drawn anew at a context build, after an Edit / Write under `.build-memo/` and at the end of every turn.
- The summary lives in `$.state` (`types/index.d.ts`); the engine's pinned notice (`$.ui.status`, drawn above the
  command's rows as `⚠ build-memo: …`) is not used.

- Budgets (D-064A, D-085A, D-123A, D-124A: the ceiling = the target + 30 %), in chars as the engine counts them (JS
  string length): GOAL.md 6,000 target / 7,800 ceiling, INDEX 5,000 / 6,500, NOW.md 10,000 / 13,000. Over a target, one more instruction
  file after the notes, `.build-memo/(build-memo) over budget` (no such file on disk), holds one line per note: its size
  vs target / ceiling, the action, and when (the next checkpoint or close-out; past the ceiling, before the next
  step). The notes' own text stays verbatim.
- Framework version (T-36): one mod serves every repo of the machine, so when a repo's manifest names an older
  version than the mod's (`hooks/version.ts`; a commit sha from before 0.7.0 counts as older), one more instruction
  file, `.build-memo/(build-memo) framework version`, has the agent tell the user to run `/setup-build-memo` there, and the
  row shows `⚠ framework 0.6.0 < 0.7.0: /setup-build-memo`. The notes load as ever.
- Context line (D-094A): once per compaction cycle (a context build re-arms it), when the main loop's context passes
  70 % of the compaction window (`autoCompactWindow`, else the model's window), the next Read / Edit / Write / Grep /
  Glob result carries a line telling the agent to write what the next step needs into NOW.md now. In-process: one
  free `$.session.usage()` per such call; the window is computed locally once per cycle, only past 70,000 tokens. Only
  those tools are matched, as a `tool.call` hook turns off the move to the background for the tools it matches.
  Subagents' calls are skipped (the figures are the main loop's).

## Install
The setup-build-memo skill does it (`tools/setup-build-memo/`): its folder holds the mod and it writes the line below.
`~/.claude/settings.json` → `"env": { "CLAUDE_CODE_PLUGIN_DIRS": "<absolute path of this folder>" }`
(user settings only; a project's settings are not read for it; several folders: split by `;` on Windows, `:` elsewhere). Restart Claude Code. The folder is watched:
saving a file reloads the mod at the end of the turn.

## Check
```
claude plugin validate tools/build-memo
claude plugin test tools/build-memo
```
