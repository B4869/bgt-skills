---
name: setup-build-memo
description: Set up or update the build-memo framework in the current repo (the notes protocol, the build-memo mod and, if wanted, the work loops), or remove it. Only the user starts it.
disable-model-invocation: true
argument-hint: "[uninstall]"
---

# setup-build-memo: the build-memo framework in this repo

The framework keeps the state of the work in `.build-memo/`, so that it survives a compaction or a new session. You set it
up with the user: you ask and explain, the script next to this file does every copy. The user may never have seen the
framework, so use plain words, in their language.

`S` below is `node "${CLAUDE_SKILL_DIR}/build-memo-install.cjs"`; `.` is the project's root (run it from there).

Start with `S status .`: it changes nothing and shows this machine's and the project's state. Skip each step below that
it shows as done. Before you change anything, tell the user in one message what is missing and what you will do, each
item marked **required** (the framework does not work without it) or **optional** (with what they lose by skipping it),
and ask what you need to know. Argument `uninstall` → § Uninstall. A framework already there → also § Update.

## Install
1. **Git identity** (required: the notes are committed in their own repo). MISSING → ask for the name and email and
   whether they hold for the whole machine, then `git config --global user.name` / `user.email`. Never invent them. If
   they want them for this project only: set them in `.build-memo` after step 5 and make its first commit then.
2. **The mod, build-memo** (required: it puts the notes back into the context after a compaction, /clear or a new
   session). Not `ok` → `S mod` writes one line into the user's Claude Code settings, which points at this skill's
   folder; other settings stay. It serves every repo on the machine that has the framework, and no other repo. It loads
   only after a restart (step 7). `another copy` at the same version or newer is fine: leave it.
3. **Auto memory off** (optional). On → recommend `"autoMemoryEnabled": false` in their user settings, and say why:
   Claude Code's own memory would be a second place for the same facts. The two drift apart, it loads into every
   session, and it lies outside the repo. They change it themselves, or ask you to.
4. **The loops** (optional): `/manager` runs a large piece of work to the end with subagents that plan, implement and
   review. They need a git repo in the project, since they commit on a branch. Without them everything else works, and
   a later /setup-build-memo can add them.
   With the loops, ask whether this repo needs a phase of its own between review and acceptance, such as a playtest or
   a deploy check. For each one, write `.claude/agents/<phase>.md` with the user: it takes the scope and GOAL, writes
   only its own record in `.build-memo/loop/`, and ends with a fixed report (STATUS pass | fail · FINDINGS · STEPS FOR THE
   USER). It is the project's own file: the framework never touches it, and git shows it, so ask whether
   it goes into the project's repo or into `.git/info/exclude` (then only this clone has it).
   No project repo (`project repo: none`) → ask whether to `git init`: required for the loops, optional otherwise (the
   notes have their own repo either way). Never init unasked, and do it before step 5.
5. **The files** (required): `S install . --loops`, or `--no-loops`.
   - Exit code 2 lists files it will not overwrite → § Edited files, then run it again with the choices.
   - It says the project's repo tracks the framework's paths → stop there and give the user its reason. Do not untrack
     anything in passing: that is a separate job.
6. **The loop phases** (only with phases from step 4): add one line under `## Standing instructions` in
   `.build-memo/INDEX.md`, with the phases in order, then commit it (`git -C .build-memo commit`):
   `- Loop phases: implement → review → playtest (by .claude/agents/playtest.md) → acceptance`
7. **Report**: what was set up, what was skipped and what that costs, and these two:
   - Restart Claude Code in this repo: the rules and the mod load only at a start. A yellow row `⏵⏵ …` under the
     status line after the first prompt shows that it works; red `⏵⏵ NOT LOADED · …` says what is wrong.
   - The notes are on this machine only. For a backup or a second machine, they make an empty **private** repo and run
     `git -C .build-memo remote add origin <url>` and `git -C .build-memo push -u origin main`. You never push the notes.

## Update
A new release reaches the machine with `npx skills update setup-build-memo -g` (the mod comes with it); this skill then
updates one repo at a time. `status` prints what an update involves: go through it with the user before step 5.
- The changelog entries since the repo's version. *Moved*: search the project's own files for each old name (CLAUDE.md,
  `.claude/` but the framework's files, scripts that read `.build-memo/`), show the user each hit with the fix you propose,
  and fix what they agree to. *Notes steps*: do them after step 5. Move text by script, so that no word is lost, and
  commit the notes. *New*: tell them in plain words.
- New feedback lines: show them. Only if the user says so, send them on (e.g. an issue in the GitHub repo this skill
  came from), after they have seen the exact text: it may name their project.
- The loops stay as they were, unless they want to add or drop them.

## Edited files
A file that differs from what was installed was changed by someone, or was the project's own before. Show each with
`S diff . <file>`, say in a sentence what the change does, and ask for one of:
- keep it: `--keep <file>`. It then misses this release's changes; the next update asks again.
- take the release's version: `--take <file>`. Their change is gone.
- merge both: `--merge <file>`. If it reports conflicts, resolve the marked places with the user.
A project's own file that only shares the name (their own `reviewer.md`, say) → suggest renaming theirs: the loops
need the framework's.

## Uninstall
`S uninstall .` removes the framework's files and keeps `.build-memo/`. The mod stays for the other repos; if this was the
last one, remove the folder from `env.CLAUDE_CODE_PLUGIN_DIRS` in the user's settings and run
`npx skills remove setup-build-memo -g`.
