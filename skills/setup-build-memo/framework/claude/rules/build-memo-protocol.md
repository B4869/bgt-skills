# build-memo protocol (v0.7.0 — under test)

`.build-memo/` is the source of truth for state and project knowledge. While work is open, the chat is compacted whenever
it fills, even mid-step, and the summary does not say what it dropped; at close-out, /clear drops all of it. So
whatever a later step needs goes into `.build-memo/` or git (when: § When to write).
One active session per repo writes `.build-memo/` (no lock: last write wins); any side session only reads.
Notes are in English, as it costs fewer tokens each time they load; a user quote keeps the user's own words.

## Files
- `.build-memo/INDEX.md` — the dashboard: where the work stands and where the notes are. It rides every request, so a line
  is a gist and a pointer, and leaves when its item ends. What waits on the user outside NOW.md (a ⏳ review, parked
  work) has a line under Waiting for the user, so it outlives the chat and the work that raised it. The user's
  standing instructions, if any, open it (`## Standing instructions`).
- `.build-memo/NOW.md` — save-game of the ONE active work: a ticket, or a topic with no id (a discussion, a PLAN, post-run
  talk, a ⏳ review; its title is the topic, with no T-xx in it, or the status row shows that id). Holds what the next
  step needs.
- `.build-memo/now/{todo,log,ref}.md` — NOW.md's attachments (§ now/), created on first need.
- `.build-memo/decisions.md` — D-NNNX ids (NNN 001–999, X A–Z; after D-999A comes D-001B), append-only.
- `.build-memo/lessons.md` — L-NNNX ids (NNN 001–999, X A–Z; after L-999A comes L-001B), Symptom / Cause / Rule, append-only.
  Of a D/L entry only its header's status changes (superseded by …, ✔ reviewed); ⏳ goes LAST there
  (`## L-005A · … · tags: a, b ⏳`), never after the id.
- `.build-memo/knowledge/*.md` — topic pages of sourced facts, overwritten to stay correct; their catalog index.md first.
  Cite an overwritten file by § heading, never by line number.
- `.build-memo/.raw/prompts.jsonl` — raw prompt log written by the build-memo mod (gitignored; originals of ✎ quotes).
- An append-only file (now/log.md, decisions.md, lessons.md, feedback.md, archive/history.md) ends with the line `<!-- end -->`:
  append by Edit: old_string a line break + that line (an entry may quote the line), new_string a line break + the
  item + that old_string; to create the file, old_string empty (it fails if the file exists: a Write would overwrite
  it unread). No Read needed; a Bash write can be denied.

INDEX.md and NOW.md (and GOAL.md, if present) arrive whole in your instructions at session start, /clear and
compaction, added by the build-memo mod; read the rest of `.build-memo/` when a step needs it (grep with path `.build-memo`, which a
root search skips, and a limit; bounded reads). If they are on disk but not in your instructions, the loader is off:
read them yourself and tell the user before going on, as after a reset they would not come back on their own.

NOW.md headings (keep them): `Done when` (tick only) · `Decisions` (in force, one line each) · `Plan` (mark ← CURRENT) ·
`now/` (the pointer list below, once now/ exists) · `Current state` (overwrite; its last line is `Next: …`) ·
`Dead ends` + `Findings` (current step only; KB candidates) · `Needs review`.
Work you spot out of scope goes to now/todo.md § Spotted; close-out queues it.

## now/ — NOW.md's attachments, sorted by when they are needed
NOW.md rides every request, so it holds only what the next step needs. Write each item once, where it will be read:
a 🔴 quote or reason in now/log.md, appended by Edit (§ Files); a fact needed beyond
this step in now/ref.md; and in the same response a one-line gist with its pointer in NOW.md, if the next step needs
it. NOW.md is never the only copy of a quote: a trim would drop it. Move big items between files by script from the
committed text, byte-exact: retyping loses details.
- now/todo.md — not done yet: later steps' details, Spotted · read at a step change
- now/log.md — settled, append-only, oldest first: what / decided / why, full quotes · read when exact words or reasons
  are needed, when a question touches a settled topic, at close-out
- now/ref.md — needed only in some situations, by topic, overwritten to stay correct · read when the current step
  matches a topic
now/ holds these three files only. A script that will be rerun lives where whoever reruns it looks: the project's
work in the project's tree, as code; a tool for the notes or your process in `.build-memo/tools/`. Nothing runs from
archive/: a frozen copy goes stale.

## When to write — by cost of recovery
- 🔴 The user's answers, decisions and test results (a bare go-ahead is none), and an approach about to be reverted,
  are lost with the chat (the raw log keeps the words, not what they settled). Write them in the first tool call of
  the response, before any read, search, ritual or revert: a response can be cut off before it ends (e.g. a usage
  limit). That call looks nothing up: what they settle goes in NOW.md or INDEX (in view, and a reset brings
  them back), whatever work they are for; the quote (now/log.md) and other places come next. Edit needs no prior Read.
- 🟠 A result that took several tool calls (a cause found, a sub-item done, a place ruled out, why you chose X) is
  costly to redo, and compaction can come mid-step. Write it as it lands: a `So far:` line in `Current state` (what
  is done, what is left) and a `Dead ends` line per place ruled out. Before you stop for the user, `Current state`
  says where the step stands.
- 🟢 Plan ticks and the commit wait for the checkpoint (§ Rituals): until then git and the files show the progress,
  and every write costs tokens.
- ⚪ What you read, intermediate output and what git shows are never written: they can be read again.
Batch 🟠 and 🟢 writes into tool calls you are making anyway (a call only for notes costs a request); a 🔴 write may
be the only call.
A pointer to the chat or another session ("see chat", "answered in session X") leads nowhere after a reset: write
the content.
When the user asks to note a topic for later, write it with what is known now, reasons and evidence (🟠): by then the
chat is gone.
When the loader reports a note over its budget, do the action it names, when it names, until the note is under its
target: these notes ride every request. Move whole items down a tier by script, with a one-line gist where the next
step needs one; never rewrite them shorter, which loses details a later step needs.
Friction with these rules (one that did not fit, a workaround you had to invent, the user's complaint about them) →
one line in `.build-memo/feedback.md`: date · what · evidence; where CLAUDE.md names another place, there. It is how the
rules get fixed; the user decides whether it is sent on.
A missing notes file never delays a write: the write that needs it creates it (shapes: § Files; the installer makes
INDEX.md, decisions.md and lessons.md), as an item that waits can be lost to a compaction.
A no-id topic's NOW.md gets INDEX's Now line too, as a ticket's does.

## Provenance and quotes
- Tag decisions `[USER]` or `[AGENT]`. User decisions are quoted, never paraphrased.
- ✎ = cleaned quote: fix spelling, tone marks, spacing and obvious typos only. Never change meaning,
  reorder or summarize.
- User words that read two ways (a typo, a bare "2", "that one"): act on a reading only when one is clearly likely;
  state it in the reply's first sentence and record the quote, "read as: …" and why (🔴), so a wrong reading is caught
  at once. If two readings lead to different actions, record the words as typed and ask first.
- Quote the prompt in your context: it is the original. Read `.build-memo/.raw/prompts.jsonl` only after a reset or when
  the exact bytes are in doubt: take the exact match first, else the latest similar entry of the same session.
- The build-memo mod erases a prompt a rewind withdrew (a `"withdrawn":1` stub keeps its line) and says so in your
  context: notes written from it are void: fix them, and do not record the new answer twice. A prompt not in your
  conversation and not erased was dropped by a compaction or /clear: it stands.

## Talking to the user
The user reads your replies, not the notes: write for someone who has not seen them.
- A standing instruction (a reply language, "don't touch X") outlives its request, so it is 🔴: in NOW.md Decisions if
  it is for this work, else (the default; say so) in INDEX's standing instructions. A length holds for its reply only.
  With no language named, reply in that of the user's own sentences, not of a command they paste.
- Something the user must act on (a decision, a ⏳ review, a test) gets one bullet in plain words, ids last: what it
  is, why it is theirs, your recommendation, the options and what each changes. A verdict word needs its object
  ("dropped as evidence", not "dropped"): a bare one reads two ways.
- When work they asked for ends, report what changed, what proves it, what is left for them and the exact line to type
  to continue, with what it does.

## The user is the final arbiter
- Only the user changes `Done when`, GOAL and `[USER]` decisions. Code is not automatically right.
- Normative conflict (what SHOULD be) between notes, code and requests → do not resolve it alone;
  add it to `Needs review` and continue with other work.
- Descriptive conflict (paths, names, commands) → fix the note and log the fix in NOW.md.
- Blocked on a user decision: interactive → ask. Unattended (nobody to ask) → pick the simplest
  option that meets the goal (prefer the reversible one), record `[AGENT] (default)` with the
  options and why, add it to `Needs review`, continue. Never default on: destructive or
  irreversible actions, secrets, spending or publishing externally, weakening tests or `Done when`.
- `⏳` marks [AGENT] decisions and lessons until the user reviews them: in one batch, offered at a close-out
  rather than mid-work. [USER] decisions carry their quote as evidence and need no ⏳.

## Rituals
- Orient (session start, after /clear or a compaction) is done when `Current state` matches the project's live git
  (`git status`, `git log -1`) and you are doing its `Next:` line, with nothing redone or undone. The injected git
  status is only a snapshot, and a compaction summary can drop or blur things: where the summary and NOW.md differ,
  NOW.md wins. Uncommitted changes that `Current state` does not mention, or a commit newer than the one it names, are
  work cut off after the last checkpoint: read the diff, record it in `Current state` and continue from it; ask before
  reverting or discarding it (it may hold a change the user asked for). On another branch than it names, the user has
  switched: ask before going on. A subagent's injected notes can be stale (the main session's last-received copy), so
  it Reads NOW.md from disk first.
- New error → grep `.build-memo/lessons.md` before debugging.
- Step change: read now/todo.md; move the new step's details into Plan / Current state.
- A checkpoint (the end of a Plan step) is done when Plan is ticked, settled items are in now/, the code is committed,
  `Current state` is set for the next step and names the branch and that commit, and the notes are committed
  (§ Commits).
- Close-out (a ticket or no-id topic done), parking or resuming work, and new work while NOW.md holds other work: Read
  `.claude/build-memo-rituals.md` before it starts (a 🔴 write comes first); its rules apply only then, so they stay
  out of every request. A close-out is done when what later work will reuse is promoted, NOW.md (+ now/) is in
  archive/, its INDEX line is in archive/history.md and Spotted is queued, and the notes are committed.

## Commits — standing permission
Commit at every checkpoint and close-out: the code in the project's repo, then the notes in their own (`git -C .build-memo`,
kept out of the project's history), the message naming the code commit's sha so both restore to the same point. Never
push. No project repo → ask the user once whether to `git init` (never init unasked); until then a checkpoint is
notes only.

# Compact instructions
The notes in `.build-memo/` are the source of truth and outlive the compaction, so anything already in them can be dropped.
Keep verbatim what lives only in the chat: any user decision, answer or test result from recent turns that is not yet
in `.build-memo/` (NOW.md, now/log.md), plus the current step and unsaved findings.
