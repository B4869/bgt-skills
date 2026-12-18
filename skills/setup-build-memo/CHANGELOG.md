# Changelog of the build-memo framework
One entry per release, newest first. /setup-build-memo reads the entries between a repo's version and its own, so each says:
- **Moved**: paths, headings and fixed lines that other files may name, old → new. A repo's own files that name an old
  one need a fix. These change only at a major version (before 1.0: a minor one).
- **Notes steps**: what to do to the repo's own notes, so that they fit the new rules.
- **New**: what the user will notice.

## 0.7.1 · 2026-12-18
- Moved: nothing.
- Notes steps: none by hand. The update sets `core.autocrlf false` in the notes' repo (unless a value is set there) and puts
  files that git had checked out with CRLF back to LF, as git holds them.
- New: `/setup-build-memo documents` sorts a project's existing documents (plans, scopes, decisions) into the notes; the
  originals stay in the notes' git, and a check lists each old line that is not in the notes · a phase of the loops is
  run by an agent: what the user tests by hand comes at the end.

## 0.7.0 · 2026-12-15
The first release as a skill, and the first with a version number.
- Moved: nothing, as this is the first release.
  What other files may name from here on: `.build-memo/` INDEX.md, NOW.md (its
  headings: build-memo-protocol.md § Files), GOAL.md, queue.md, feedback.md, decisions.md, lessons.md, now/{todo,log,ref}.md,
  knowledge/index.md, loop/{backlog.md,tickets/,reviews/,spec.md,STOP}, parked/, archive/history.md; `.claude/`
  rules/build-memo-protocol.md, build-memo-rituals.md, build-memo-wiki.js, build-memo-manifest.json, skills/manager/, agents/{leader,
  reviewer,worker,debugger}.md, templates/{GOAL,backlog}.md.
- Notes steps: none.
- New: friction with the rules is noted in `.build-memo/feedback.md` and shown at the next update · a repo names its loop
  phases once, in INDEX's standing instructions (`Loop phases: …`) · the build-memo mod says when a repo's framework is
  older than the loader · an update never overwrites an edited file unasked · the framework's files stay out of the
  project's repo (`.git/info/exclude`) · the row under the status line shows the work, its step and what waits for you
  (`⏵⏵ T-37 · step 2/4 (⏳ 3 waiting for you)`), and follows the notes as they change.
