#!/usr/bin/env node
// build-memo-install.cjs — puts the build-memo framework into a project, from the files next to it (the setup-build-memo skill's
// folder, built by the source repo's tools/build-memo-release.cjs). The skill runs it; every choice is asked there.
//
//   node build-memo-install.cjs status [<path>]      what is set up on this machine and in the project; changes nothing
//   node build-memo-install.cjs mod                  point Claude Code's user settings at the mod in this folder
//   node build-memo-install.cjs install <path> [--loops | --no-loops] [--keep <file>] [--take <file>] [--merge <file>]
//                                               install, or update what is there
//   node build-memo-install.cjs diff <path> <file>   what was changed in an installed file
//   node build-memo-install.cjs originals <path> <file or folder>…
//                                               copy the project's documents, as they are, to .build-memo/originals/ and commit them there
//   node build-memo-install.cjs check-originals <path> [<file>…]
//                                               each line of the originals that is not in the notes, nor in the files named; exit 1 if any
//   node build-memo-install.cjs uninstall <path>     remove the framework's files; .build-memo/ stays
//
// An installed file that was edited (its hash is not the manifest's), or a file of the project's own at that path, is
// never replaced or removed unasked: install stops with exit code 2 before it changes anything, until each has a
// --keep (leave it), --take (the release's version) or --merge (both changes; conflicts are marked in the file).
// Needs node and git.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib');
const { createHash } = require('crypto'), { spawnSync } = require('child_process');

const CORE = ['.claude/rules/build-memo-protocol.md', '.claude/build-memo-rituals.md', '.claude/build-memo-wiki.js'];
const LOOPS = ['.claude/skills/manager/', '.claude/agents/leader.md', '.claude/agents/reviewer.md',
  '.claude/agents/worker.md', '.claude/agents/debugger.md',
  '.claude/templates/GOAL.md', '.claude/templates/backlog.md'];
// Starting notes: created only when missing, the project's own from then on.
const SCAFFOLD = ['INDEX.md', 'decisions.md', 'lessons.md'];
const MANIFEST = '.claude/build-memo-manifest.json';
const BASE = '.claude/build-memo-base.json.gz';   // the released texts as installed: diff and merge need them
const NOTES_GITIGNORE = ['.raw/', '*.stackdump'];
const FEEDBACK = '.build-memo/feedback.md';
const ORIGINALS = 'originals';   // in .build-memo/, only while the project's documents are sorted into the notes

const FRAMEWORK = path.join(__dirname, 'framework'), MOD = path.join(__dirname, 'mod');
const bundled = (rel) => path.join(FRAMEWORK, rel.replace(/^\.claude\//, 'claude/'));
const VERSION = fs.readFileSync(path.join(__dirname, 'VERSION'), 'utf8').trim();

class Stop extends Error { constructor(m, code = 1) { super(m); this.code = code; } }
const say = (m) => console.log(m);
const fwd = (p) => p.replace(/\\/g, '/');
const lf = (s) => s.replace(/\r\n/g, '\n');   // a line-ending change alone is not an edit
const hash = (s) => createHash('sha256').update(lf(s)).digest('hex');
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
const write = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const today = () => new Date().toLocaleDateString('sv-SE');   // local date, YYYY-MM-DD

function readJson(f) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Stop(`${fwd(f)} is not valid JSON (${e.message}): fix it first`); }
}
function git(cwd, ...args) {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  if (r.error) throw new Stop(`git does not run: ${r.error.message}`);
  return { ok: r.status === 0, code: r.status, out: (r.stdout || '').trimEnd(), err: (r.stderr || '').trim() };
}

// 1 when a > b, -1 when a < b, 0 when equal. A version that is no number (a commit sha, before 0.7.0) is older.
function compare(a, b) {
  const [x, y] = [a, b].map((v) => (/^\d+\.\d+\.\d+$/.test(v) ? v.split('.').map(Number) : [-1]));
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0) ? 1 : -1;
  return 0;
}

// Expand list entries (a trailing / = the whole folder) into the release's files.
function expand(entries) {
  return entries.flatMap((rel) => (!rel.endsWith('/') ? [rel]
    : fs.readdirSync(bundled(rel), { recursive: true, withFileTypes: true }).filter((d) => d.isFile())
      .map((d) => rel + fwd(path.relative(bundled(rel), path.join(d.parentPath, d.name)))).sort()));
}

function resolveTarget(arg) {
  const t = path.resolve(arg || '.');
  if (!fs.existsSync(t) || !fs.statSync(t).isDirectory()) throw new Stop(`not a folder: ${arg}`);
  return t;
}

// ── the project ──────────────────────────────────────────────────────────────

// The project's repo: `prefix` is the target's path inside it ('' at its root), null when there is none.
function projectRepo(target) {
  const r = git(target, 'rev-parse', '--show-prefix');
  return r.ok ? { prefix: r.out } : null;
}
const hasOwnRepo = (dir) => fs.existsSync(path.join(dir, '.git'));

function tracked(target, files) {
  const r = git(target, 'ls-files', '--', ...files, MANIFEST, '.build-memo');
  return r.ok && r.out ? r.out.split('\n') : [];
}

function installed(target) {
  const f = path.join(target, MANIFEST);
  if (!fs.existsSync(f)) return null;
  const m = readJson(f);
  // Before 0.7.0 `files` was a plain list: no hashes, so a file that differs from the release counts as edited.
  const files = Array.isArray(m.files) ? Object.fromEntries(m.files.map((r) => [r, null])) : m.files || {};
  for (const rel of Object.keys(files)) {
    if (!rel.startsWith('.claude/') || rel.split('/').includes('..')) throw new Stop(`${MANIFEST} lists ${rel}, not a framework path`);
  }
  delete files[MANIFEST];
  return { version: String(m.version), loops: !!m.loops, feedbackSeen: m.feedbackSeen || 0, files };
}

function readBase(target) {
  const f = path.join(target, BASE);
  try { return JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8')); } catch { return {}; }
}

// What an install of `files` does to each path: write · remove · edited (needs the user's choice).
function plan(target, files, old) {
  const out = [];
  for (const rel of new Set([...files, ...Object.keys(old ? old.files : {})])) {
    const now = read(path.join(target, rel)), isListed = files.includes(rel);
    if (now === null) { if (isListed) out.push({ rel, act: 'write' }); continue; }
    const isOurs = (old && old.files[rel] === hash(now)) || (isListed && hash(now) === hash(read(bundled(rel))));
    out.push({ rel, isListed, act: !isOurs ? 'edited' : isListed ? 'write' : 'remove' });
  }
  return out;
}

// Delete a file, then its parent folders while they are empty, up to (not incl.) .claude/.
function removeFile(target, rel) {
  fs.rmSync(path.join(target, rel), { force: true });
  for (let d = path.dirname(rel); d !== '.claude' && d !== '.'; d = path.dirname(d)) {
    const dir = path.join(target, d);
    if (!fs.existsSync(dir)) continue;
    if (fs.readdirSync(dir).length) return;
    fs.rmdirSync(dir);
  }
}

// Three-way: the installed file's edits and the release's changes, both against the text first installed.
function merge(target, rel) {
  const base = readBase(target)[rel];
  if (base === undefined) throw new Stop(`--merge ${rel}: the text it was installed with is not kept here; use --keep or --take`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'build-memo-merge-'));
  try {
    const [a, b, c] = [['yours', read(path.join(target, rel))], ['installed', base], [`build-memo-${VERSION}`, read(bundled(rel))]]
      .map(([name, text]) => { const f = path.join(tmp, name); fs.writeFileSync(f, lf(text)); return f; });
    const r = spawnSync('git', ['merge-file', '-p', '-L', 'yours', '-L', 'installed', '-L', `build-memo ${VERSION}`, a, b, c], { encoding: 'utf8' });
    if (r.status === null || r.status > 127) throw new Stop(`--merge ${rel}: git merge-file failed: ${r.stderr}`);
    write(path.join(target, rel), r.stdout);
    return r.status;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// The lines git ignores in this clone only: .git/info/exclude is never committed, so the team sees nothing.
function excludeBlock(target, entries) {
  const repo = projectRepo(target);
  if (!repo) return 'no project repo: nothing to hide (after a later `git init`, run /setup-build-memo again)';
  const at = `/${repo.prefix}`;
  const open = `# >>> build-memo framework ${at} (written by /setup-build-memo)`, close = `# <<< build-memo framework ${at}`;
  const f = path.resolve(target, git(target, 'rev-parse', '--git-path', 'info/exclude').out);
  const lines = lf(read(f) || '').split('\n');
  const i = lines.indexOf(open), j = lines.indexOf(close, i);
  if (i >= 0 && j < 0) throw new Stop(`${fwd(f)}: the build-memo framework block has no end line (${close}): fix it by hand`);
  if (i >= 0) lines.splice(i, j - i + 1);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  write(f, [...lines, open, ...entries.map((e) => at + e), '*.stackdump', close, ''].join('\n'));
  return `.git/info/exclude: ${entries.length + 1} lines (this clone only)`;
}

// The notes are scripts' and the Edit tool's text: git must not change their line endings (Git for Windows sets
// core.autocrlf=true for every repo). With it off, a file git had checked out as CRLF would show as edited in every line,
// so those go back to the LF that git holds. A value someone set in this repo stays.
function keepLineEndings(notes) {
  if (git(notes, 'config', '--local', '--get', 'core.autocrlf').ok) return '';
  const changed = git(notes, 'ls-files', '--eol', '-z').out.split('\0')
    .map((l) => /^i\/lf\s+w\/(?:crlf|mixed)\s+attr\/\s*\t(.+)$/s.exec(l)).filter(Boolean).map((m) => m[1]);
  const edited = new Set(git(notes, 'diff', '--name-only', '-z').out.split('\0'));
  for (const rel of changed) {
    const f = path.join(notes, rel);
    fs.writeFileSync(f, fs.readFileSync(f, 'latin1').replace(/\r\n/g, '\n'), 'latin1');
  }
  const set = git(notes, 'config', '--local', 'core.autocrlf', 'false');
  if (!set.ok) throw new Stop(`git config in .build-memo failed: ${set.err}`);
  // git still has the CRLF size of the files nobody edited, and would call them changed: add them again, the same text.
  const same = changed.filter((rel) => !edited.has(rel));
  if (same.length) git(notes, 'add', '--', ...same);
  return `; core.autocrlf false${changed.length ? `, ${changed.length} file(s) back to LF` : ''}`;
}

function notesRepo(target) {
  const notes = path.join(target, '.build-memo'), ignore = path.join(notes, '.gitignore');
  const have = lf(read(ignore) || '').split('\n').filter(Boolean);
  const missing = NOTES_GITIGNORE.filter((l) => !have.includes(l));
  if (missing.length) write(ignore, [...have, ...missing, ''].join('\n'));
  if (hasOwnRepo(notes)) return `.build-memo/.git: kept${keepLineEndings(notes)}`;
  const init = git(notes, 'init', '--quiet', '-b', 'main');
  if (!init.ok) throw new Stop(`git init in .build-memo failed: ${init.err}`);
  keepLineEndings(notes);
  git(notes, 'add', '-A');
  const c = git(notes, 'commit', '--quiet', '-m', `notes: their own repo, by setup-build-memo ${VERSION}`);
  return c.ok ? '.build-memo/.git: created, first commit made'
    : `.build-memo/.git: created, but the FIRST COMMIT FAILED (${(c.err || c.out).split('\n')[0]}): fix it, then commit by hand`;
}

// The changelog's entries after `from`, up to this release.
function changelogSince(from) {
  return lf(fs.readFileSync(path.join(__dirname, 'CHANGELOG.md'), 'utf8')).split(/^(?=## )/m).slice(1)
    .filter((e) => compare(e.match(/^## (\S+)/)[1], from) > 0).join('').trim();
}
const feedbackLines = (target) =>
  lf(read(path.join(target, FEEDBACK)) || '').split('\n').filter((l) => l.trim() && !/^(#|<!--)/.test(l));

function install(target, { loops, choices }) {
  if (!fs.existsSync(FRAMEWORK)) throw new Stop('no framework/ next to this script: run it from the released skill');
  const old = installed(target);
  if (old && compare(old.version, VERSION) > 0) {
    throw new Stop(`the project has ${old.version}, newer than this skill's ${VERSION}: update the skill first (npx skills update setup-build-memo -g)`);
  }
  const withLoops = loops ?? (old ? old.loops : false);
  const entries = [...CORE, ...(withLoops ? LOOPS : [])], files = expand(entries);
  const inRepo = tracked(target, [...files, ...Object.keys(old ? old.files : {})]);
  if (inRepo.length) {
    throw new Stop(`the project's repo tracks ${inRepo.length} of the framework's paths (e.g. ${inRepo.slice(0, 3).join(', ')}). ` +
      'The notes keep their own repo and the framework stays out of the project\'s, so these must leave the project\'s repo first. ' +
      'That changes the project\'s history for everyone who pulls it: a separate job, decided with the user. Nothing was changed.');
  }

  const steps = plan(target, files, old), edited = steps.filter((s) => s.act === 'edited');
  for (const rel of choices.keys()) if (!edited.some((s) => s.rel === rel)) throw new Stop(`${rel} needs no choice. Nothing was changed.`);
  const open = edited.filter((s) => !choices.has(s.rel));
  if (open.length) {
    throw new Stop(`not the installed text any more, or the project's own file. Nothing was changed; choose for each (see \`diff\`):\n${
      open.map((s) => `  ${s.rel}${s.isListed ? '' : '   (no longer part of the framework: --take removes it)'}`).join('\n')}`, 2);
  }
  for (const s of edited) {
    if (choices.get(s.rel) !== 'merge') continue;
    if (!s.isListed) throw new Stop(`--merge ${s.rel}: this release has no such file; use --keep or --take. Nothing was changed.`);
    if (readBase(target)[s.rel] === undefined) throw new Stop(`--merge ${s.rel}: the text it was installed with is not kept here; use --keep or --take. Nothing was changed.`);
  }

  say(`${old ? `updating ${old.version} → ${VERSION}` : `installing ${VERSION}`}${withLoops ? ' + loops' : ''}: ${fwd(target)}`);
  for (const { rel, act, isListed } of steps) {
    const how = act === 'edited' ? choices.get(rel) : act;
    if (how === 'keep') say(`  kept ${rel} (edited)`);
    else if (how === 'merge') {
      const n = merge(target, rel);
      say(n ? `  merged ${rel}: ${n} CONFLICT(S) marked in the file, resolve them now` : `  merged ${rel}`);
    } else if (isListed === false) { removeFile(target, rel); say(`  removed ${rel} (no longer part of the framework)`); }
    else { write(path.join(target, rel), lf(read(bundled(rel)))); say(`  wrote ${rel}`); }
  }
  const texts = Object.fromEntries(files.map((rel) => [rel, lf(read(bundled(rel)))]));
  const feedback = feedbackLines(target);
  write(path.join(target, BASE), zlib.gzipSync(JSON.stringify(texts)));
  write(path.join(target, MANIFEST), `${JSON.stringify({ package: 'build-memo', version: VERSION, loops: withLoops, updated: today(),
    feedbackSeen: feedback.length, files: Object.fromEntries(files.map((rel) => [rel, hash(texts[rel])])) }, null, 2)}\n`);
  for (const name of SCAFFOLD) {
    const to = path.join(target, '.build-memo', name);
    if (fs.existsSync(to)) continue;
    write(to, lf(fs.readFileSync(path.join(__dirname, 'scaffold', name), 'utf8')));
    say(`  created .build-memo/${name}`);
  }
  say(`  ${excludeBlock(target, [...entries, MANIFEST, BASE, '.build-memo/'])}`);
  say(`  ${notesRepo(target)}`);
  if (old) report(old, feedback);
}

function report(old, feedback) {
  const log = changelogSince(old.version), fresh = feedback.slice(old.feedbackSeen);
  if (log) say(`\nchangelog since ${old.version}:\n${log}`);
  if (fresh.length) say(`\nnew in ${FEEDBACK} (the user decides whether to send it):\n${fresh.join('\n')}`);
}

function diff(target, rel) {
  const now = read(path.join(target, rel));
  if (now === null) throw new Stop(`no ${rel} there`);
  const base = readBase(target)[rel];
  const isInRelease = fs.existsSync(bundled(rel));
  if (base === undefined && !isInRelease) throw new Stop(`${rel}: no text to compare it with`);
  say(base !== undefined ? `what was changed in ${rel} since it was installed:`
    : `${rel} was not installed with a kept text: below, this release's version (-) against the file there (+)`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'build-memo-diff-'));
  try {
    fs.writeFileSync(path.join(tmp, 'a'), base ?? lf(read(bundled(rel))));
    fs.writeFileSync(path.join(tmp, 'b'), lf(now));
    const r = spawnSync('git', ['diff', '--no-index', '--no-color', '--', 'a', 'b'], { cwd: tmp, encoding: 'utf8' });
    say(r.stdout.split('\n').slice(4).join('\n').trimEnd() || '(no difference)');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ── the project's own documents, sorted into the notes (the skill's § Documents) ──

const textOf = (f) => { const b = fs.readFileSync(f); return b.includes(0) ? null : b.toString('utf8').replace(/^\uFEFF/, ''); };
function filesUnder(p) {
  if (!fs.statSync(p).isDirectory()) return [p];
  return fs.readdirSync(p).filter((n) => n !== '.git' && n !== '.raw').flatMap((n) => filesUnder(path.join(p, n)));
}

function originals(target, args) {
  const notes = path.join(target, '.build-memo');
  if (!hasOwnRepo(notes)) throw new Stop('.build-memo has no repo of its own: install the framework first');
  const copies = args.flatMap((a) => {
    const p = path.resolve(target, a), rel = fwd(path.relative(target, p));
    if (!fs.existsSync(p)) throw new Stop(`not there: ${a}. Nothing was copied.`);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || /^\.(build-memo|git)(\/|$)/.test(rel)) throw new Stop(`not a document of the project: ${a}. Nothing was copied.`);
    return filesUnder(p);
  }).map((f) => [f, path.join(notes, ORIGINALS, path.relative(target, f))]);
  const there = copies.find(([, to]) => fs.existsSync(to));
  if (there) throw new Stop(`copied before: ${fwd(path.relative(target, there[1]))}. Nothing was copied.`);
  for (const [from, to] of copies) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); }
  git(notes, 'add', '-f', '--', ORIGINALS);
  const c = git(notes, 'commit', '--quiet', '-m', 'The project\'s documents as they were, before they are sorted into the notes', '--', ORIGINALS);
  if (!c.ok) throw new Stop(`copied, but the commit in .build-memo failed (${(c.err || c.out).split('\n')[0]}): fix it and commit before going on`);
  say(`${copies.length} file(s) in .build-memo/${ORIGINALS}/, commit ${git(notes, 'rev-parse', '--short', 'HEAD').out} of the notes' repo`);
}

// A heading's level, a quote mark or a tick box may change on the way; the words may not.
const bare = (l) => l.trim().replace(/^(?:(?:#+|>|[-*] \[[ xX]\]|[-*])\s+)+/, '');

function checkOriginals(target, also) {
  const notes = path.join(target, '.build-memo'), from = path.join(notes, ORIGINALS);
  if (!fs.existsSync(from)) throw new Stop(`no .build-memo/${ORIGINALS}/: nothing to check`);
  const now = filesUnder(notes).filter((f) => !f.startsWith(from + path.sep));
  const have = new Set([...now, ...also.map((a) => path.resolve(target, a))].flatMap((f) => (textOf(f) || '').split(/\r?\n/).map(bare)));
  let lines = 0, missing = 0;
  for (const f of filesUnder(from)) {
    const rel = fwd(path.relative(from, f)), text = textOf(f);
    if (text === null) { say(`${rel}: not text, not checked`); continue; }
    text.split(/\r?\n/).forEach((l, i) => {
      if (!/[\p{L}\p{N}]/u.test(l)) return;
      lines++;
      if (!have.has(bare(l))) { missing++; say(`${rel}:${i + 1}: ${l.trim()}`); }
    });
  }
  const cr = now.filter((f) => (textOf(f) || '').includes('\r'));
  for (const f of cr) say(`CRLF line endings: ${fwd(path.relative(target, f))}`);
  say(`${lines} lines checked, ${missing} not found`);
  if (missing || cr.length) process.exitCode = 1;
}

function uninstall(target) {
  const old = installed(target);
  if (!old) throw new Stop(`no ${MANIFEST} in ${fwd(target)}: nothing to uninstall`);
  say(`uninstalling ${old.version} from ${fwd(target)}`);
  for (const [rel, was] of Object.entries(old.files)) {
    const now = read(path.join(target, rel));
    if (now === null) continue;
    if (was !== hash(now)) { say(`  kept ${rel} (edited): delete it by hand if it is not needed`); continue; }
    removeFile(target, rel);
    say(`  removed ${rel}`);
  }
  removeFile(target, BASE);
  removeFile(target, MANIFEST);
  say(`  ${excludeBlock(target, ['.build-memo/'])}`);
  say('  .build-memo/ is kept, with its repo');
}

// ── this machine ─────────────────────────────────────────────────────────────

const settingsFile = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json');
const readSettings = () => (fs.existsSync(settingsFile()) ? readJson(settingsFile()) : {});
const samePath = (a, b) => path.relative(a, b) === '';

// The build-memo mod among the folders Claude Code loads mods from: { dir, version }, version null when nothing is there.
function loaderIn(dirs) {
  for (const dir of dirs) {
    const f = path.join(dir, '.claude-plugin', 'plugin.json');
    if (fs.existsSync(f)) { const p = readJson(f); if (p.name === 'build-memo') return { dir, version: p.version }; }
    else if (samePath(dir, MOD) || /[\\/](setup-)?build-memo\b/.test(dir)) return { dir, version: null };
  }
  return null;
}
const pluginDirs = (v) => String(v || '').split(path.delimiter).filter(Boolean);

function modState() {
  const mod = loaderIn(pluginDirs((readSettings().env || {}).CLAUDE_CODE_PLUGIN_DIRS));
  if (!mod) return 'MISSING: Claude Code is not told to load it';
  if (mod.version === null) return `BROKEN: the settings point at ${fwd(mod.dir)}, where there is none`;
  const where = samePath(mod.dir, MOD) ? 'this skill\'s' : `another copy, ${fwd(mod.dir)}`;
  if (compare(mod.version, VERSION) < 0) return `OLD: ${mod.version} (${where}), this skill has ${VERSION}`;
  const here = loaderIn(pluginDirs(process.env.CLAUDE_CODE_PLUGIN_DIRS));
  return `ok: ${mod.version} (${where})${here ? '' : '; not loaded in this session yet: restart Claude Code'}`;
}

function setMod() {
  const f = settingsFile(), s = readSettings();
  const old = pluginDirs((s.env || {}).CLAUDE_CODE_PLUGIN_DIRS), mine = loaderIn(old);
  const dirs = [...old.filter((d) => !mine || d !== mine.dir), MOD];
  s.env = { ...s.env, CLAUDE_CODE_PLUGIN_DIRS: dirs.join(path.delimiter) };
  write(f, `${JSON.stringify(s, null, 2)}\n`);
  say(`${fwd(f)}: env.CLAUDE_CODE_PLUGIN_DIRS = ${s.env.CLAUDE_CODE_PLUGIN_DIRS}\nRestart Claude Code: it reads this only when it starts.`);
}

function status(target) {
  const id = (cwd) => [git(cwd, 'config', 'user.name').out, git(cwd, 'config', 'user.email').out];
  const notes = path.join(target, '.build-memo'), [name, email] = id(hasOwnRepo(notes) ? notes : os.tmpdir());
  const repo = projectRepo(target), old = installed(target);
  say(`this skill: ${VERSION}`);
  say(`git identity for the notes: ${name && email ? `${name} <${email}>` : 'MISSING: their commits will fail'}`);
  say(`mod (build-memo): ${modState()}`);
  say(`auto memory: ${readSettings().autoMemoryEnabled === false ? 'off' : 'on'}`);
  say(`project: ${fwd(target)}`);
  say(`project repo: ${repo ? `yes${repo.prefix ? ` (this is its subfolder ${repo.prefix})` : ''}` : 'none'}`);
  if (!old) { say(`framework: not installed${fs.existsSync(notes) ? '; a .build-memo/ folder is there already' : ''}`); return; }
  say(`framework: ${old.version}${old.loops ? ' + loops' : ''}${compare(old.version, VERSION) < 0 ? ` → ${VERSION} available` : ''}`);
  const edited = plan(target, expand([...CORE, ...(old.loops ? LOOPS : [])]), old).filter((s) => s.act === 'edited');
  if (edited.length) say(`edited since the install:\n${edited.map((s) => `  ${s.rel}`).join('\n')}`);
  report(old, feedbackLines(target));
}

function main([cmd, ...args]) {
  const rest = [], choices = new Map();
  let loops = null;
  while (args.length) {
    const a = args.shift(), choice = /^--(keep|take|merge)$/.exec(a);
    if (choice) {
      if (!args.length) throw new Stop(`${a} needs a file`);
      choices.set(fwd(args.shift()), choice[1]);
    } else if (a === '--loops' || a === '--no-loops') loops = a === '--loops';
    else if (a.startsWith('--')) throw new Stop(`unknown option ${a}`);
    else rest.push(a);
  }
  if (cmd === 'status') status(resolveTarget(rest[0]));
  else if (cmd === 'mod') setMod();
  else if (cmd === 'install' && rest[0]) install(resolveTarget(rest[0]), { loops, choices });
  else if (cmd === 'diff' && rest[1]) diff(resolveTarget(rest[0]), fwd(rest[1]));
  else if (cmd === 'originals' && rest[1]) originals(resolveTarget(rest[0]), rest.slice(1));
  else if (cmd === 'check-originals' && rest[0]) checkOriginals(resolveTarget(rest[0]), rest.slice(1));
  else if (cmd === 'uninstall' && rest[0]) uninstall(resolveTarget(rest[0]));
  else throw new Stop('usage: build-memo-install.cjs status [<path>] | mod | install <path> [--loops|--no-loops] [--keep|--take|--merge <file>]… | diff <path> <file> | originals <path> <file>… | check-originals <path> [<file>…] | uninstall <path>');
}

module.exports = { CORE, LOOPS };
if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (e) {
    if (!(e instanceof Stop)) throw e;
    console.error(`build-memo-install: ${e.message}`);
    process.exitCode = e.code;
  }
}
