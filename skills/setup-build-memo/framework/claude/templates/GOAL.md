# GOAL — <short name>
The user's: written with the user in PLAN, changed only by an amendment the user approves (§ Amendments). Copy to
`.build-memo/GOAL.md` in PLAN; the build-memo mod injects it while the goal is open. Size: under 6,000 chars (the loader
warns); over it, the Amendments' quotes move to the Manager's now/log.md, never the user's own sections.
Branch: goal/<name> from <the user's branch>
Phases: implement → review → acceptance   <INDEX's `Loop phases:` line instead, if it has one; a repo phase goes before acceptance: <name> (by .claude/agents/<file>); one a person runs goes into acceptance>
Budget: <delete this line unless the user sets a limit: max N tickets, or stop at a date>

## Goal
[USER] ✎ "<what the user wants, in their words>"
Why: [USER] ✎ "<their reason>"   <or: read as: <the reading the user said yes to>>

## Done when  (the whole goal; each item a command or an observable check)
- [ ] <e.g. `npm test` passes with 0 failures>
- [ ] <e.g. `git diff --stat <branch>...goal/<name>` touches only src/auth/ (excludes: .playtest/, generated files)>
- [ ] <e.g. [human-test] the user logs in and sees the dashboard (the user runs it at the end)>

## Not in scope
- <what the work must not build or change>

## Constraints  (one line each: what the work must keep that the code and docs do not say)
- <e.g. data saved by older versions still loads>
- <a long behavior spec: `.build-memo/loop/spec.md`, approved with GOAL and changed like it>

## Hard stops  (this project's, beyond the loop rules' list)
- none   <or e.g. a change to a save format that older worlds cannot read>

## Amendments  (only with the user: A-n · date · [USER] "quote" · what changed; a changed Done when item names its A-n)
- none
