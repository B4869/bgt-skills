# build-memo rituals for one moment: close-out, parking, new work (v0.7.0)
Read when a close-out starts, when work is parked or resumed, or when new work starts while NOW.md holds other work
(build-memo-protocol.md § Rituals). The protocol still applies; these rules add to it only at those moments.

## Close-out
- Close-out (ticket or no-id topic done): promote Findings, now/log.md and now/ref.md → decisions / lessons / knowledge (⏳ where due);
  a fact goes into its topic's page (knowledge/index.md), merged there, overwriting what it supersedes, never a
  dated section per ticket; a new topic gets a new page and its catalog line; after an ingest,
  `node .claude/build-memo-wiki.js lint` (silent when clean) and fix what it names;
  promote only what a later ticket will reuse, whatever a "→ KB" tag written mid-ticket says (a rejected alternative
  stays in its decision + the archive) → move NOW.md (+ now/) to archive/ → update INDEX (below) → start NOW.md for the
  next ticket, if one starts now → commit.
  INDEX no longer lists the work: archive/history.md has one more line for it, appended by Edit as now/log.md is
  (build-memo-protocol.md § now/; the format is on its Map line). `State:` says where the goal stands now. Each Spotted item is a Queue line, or
  sits at the pointer of the queued item it feeds; each open `Needs review` item is a line under Waiting for the user.
  The work that starts next, if any, has the Now line. If Waiting for the user lists items, the reply offers them in
  one line, as one batch.
  Last: ask the user to /clear. It drops the chat, which by now holds nothing a later step needs, and a fresh context
  works better and costs less per request (/clear itself is free).

## New work, parking, resuming
- NOW.md and INDEX's Now line always name the same one work, so a reset brings back the right one. When new work
  starts while NOW.md holds other work: a no-id topic the new ticket continues becomes the ticket (the id goes into its
  title and Now line; the file stays); other work is closed out first, or parked if it will resume later: its NOW.md
  (+ now/) moves to `.build-memo/parked/` and its line to Waiting for the user (`resume · …`). On resume both move back.

## Where closed and parked work goes
- `.build-memo/archive/YYYY-MM-DD_T-xx.md` (no id: `YYYY-MM-DD_<slug>.md`) — closed NOW.md with a 3-line summary on top;
  with now/ it is a folder `archive/YYYY-MM-DD_T-xx/` or `…_<slug>/` (NOW.md + now/).
- `.build-memo/parked/T-xx.md` (no id: `parked/<slug>.md`; a folder with now/)
  — NOW.md of parked work (§ New work, parking, resuming).
