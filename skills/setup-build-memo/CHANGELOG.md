# Changelog of the build-memo framework
One entry per release, newest first. /setup-build-memo reads the entries between a repo's version and its own, so each says:
- **Moved**: paths, headings and fixed lines that other files may name, old → new. A repo's own files that name an old
  one need a fix. These change only at a major version (before 1.0: a minor one).
- **Notes steps**: what to do to the repo's own notes, so that they fit the new rules.
- **New**: what the user will notice.

## 0.7.0 · 2026-12-15
The first release as a skill, and the first with a version number.
- Moved (the framework was called notes before this release): `.notes/` → `.build-memo/` · `.claude/` rules/notes-protocol.md →
  rules/build-memo-protocol.md, notes-rituals.md → build-memo-rituals.md, notes-wiki.js → build-memo-wiki.js,
  notes-manifest.json → build-memo-manifest.json, notes-base.json.gz → build-memo-base.json.gz · the mod notes-loader →
  build-memo. The mod still reads a repo under the old names; this skill does not move one.
  What other files may name from here on: `.build-memo/` INDEX.md, NOW.md (its
  headings: build-memo-protocol.md § Files), GOAL.md, queue.md, feedback.md, decisions.md, lessons.md, now/{todo,log,ref}.md,
  knowledge/index.md, loop/{backlog.md,tickets/,reviews/,spec.md,STOP}, parked/, archive/history.md; `.claude/`
  rules/build-memo-protocol.md, build-memo-rituals.md, build-memo-wiki.js, build-memo-manifest.json, skills/manager/, agents/{leader,
  reviewer,worker,debugger}.md, templates/{GOAL,backlog}.md.
- Notes steps: none from v0.6 but the folder's new name; entries that are append-only keep the old one.
- New: friction with the rules is noted in `.build-memo/feedback.md` and shown at the next update · a repo names its loop
  phases once, in INDEX's standing instructions (`Loop phases: …`) · the build-memo mod says when a repo's framework is
  older than the loader · an update never overwrites an edited file unasked · the framework's files stay out of the
  project's repo (`.git/info/exclude`) · the row under the status line shows the work, its step and what waits for you
  (`⏵⏵ T-37 · step 2/4 (⏳ 3 waiting for you)`), and follows the notes as they change.
