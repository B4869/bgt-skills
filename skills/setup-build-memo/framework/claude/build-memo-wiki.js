#!/usr/bin/env node
// build-memo-wiki.js: the notes' knowledge pages and decision log, by script (D-140A, D-141A). Run from the project root
// (or below it); it finds .build-memo/ upward. Reads only, writes nothing.
//   node .claude/build-memo-wiki.js lint              pages over 8,000 chars, the catalog vs the pages, line pointers into
//                                                 an overwritten file, D/L header shape; silent when clean (exit 1 if not)
//   node .claude/build-memo-wiki.js in-force [word]   decisions in force (status not "superseded …"), one line each,
//                                                 those whose entry holds the word (case ignored)
//   node .claude/build-memo-wiki.js show <D-NNNX|L-NNNX>   one entry whole
'use strict';
const fs = require('fs'), path = require('path');

// An L2 page: target ~8,000, ceiling ~10,400 chars as the engine counts them (JS string length) (D-064A, D-124A).
const PAGE = { target: 8000, ceiling: 10400 };
// Append-only files keep the pointers they were written with (they are history); the lint reads the rest.
const APPEND_ONLY = /(^|\/)(decisions|lessons|history|log)\.md$/;
const SKIP_DIRS = new Set(['archive', '.raw', '.git', 'stash']);
const POINTER = /\b(?:knowledge|design)\/[\w.-]+\.md:\d+/g;   // a line number into an overwritten file (D-141A)
const D_HEAD = /^## D-\d{3}[A-Z] · \d{4}-\d{2}-\d{2} · [^·]+ · by: [^·]+ · \S.*$/;
const L_HEAD = /^## L-\d{3}[A-Z] · \d{4}-\d{2}-\d{2} · [^·]+ · tags: \S.*$/;
const ID_LIKE = /^#{1,6}\s+[A-Za-z]+-?\d+/;   // a heading whose first word is id-like (D-022A)

function findNotes() {
  for (let d = process.cwd(); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.build-memo'))) return path.join(d, '.build-memo');
    if (path.dirname(d) === d) { console.error('build-memo-wiki: no .build-memo/ here or above'); process.exit(2); }
  }
}
const NOTES = findNotes();
const read = (rel) => fs.readFileSync(path.join(NOTES, rel), 'utf8');
const lines = (text) => text.split(/\r?\n/);
const fmt = (n) => n.toLocaleString('en-US');

function walk(rel, out = []) {
  for (const d of fs.readdirSync(path.join(NOTES, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) { if (!SKIP_DIRS.has(d.name)) walk(r, out); }
    else if (d.name.endsWith('.md')) out.push(r);
  }
  return out;
}

function lintPages(say) {
  const dir = path.join(NOTES, 'knowledge');
  if (!fs.existsSync(dir)) return;
  const pages = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  for (const p of pages) {
    const n = read(`knowledge/${p}`).length;
    if (n <= PAGE.target) continue;
    const when = n > PAGE.ceiling ? `over its ceiling of ${fmt(PAGE.ceiling)}: before the next step`
      : `over its target of ${fmt(PAGE.target)}: at this close-out`;
    say(`knowledge/${p}: ${fmt(n)} chars, ${when}, split it by topic, whole § sections by script (D-087A)`);
  }
  if (!pages.includes('index.md')) { say('knowledge/index.md: missing (the catalog, D-141A)'); return; }
  const linked = new Set([...read('knowledge/index.md').matchAll(/\]\(([^)#\s]+\.md)\)/g)].map((m) => m[1]));
  for (const l of linked) if (!pages.includes(l)) say(`knowledge/index.md: links ${l}, which does not exist`);
  for (const p of pages) if (p !== 'index.md' && !linked.has(p)) say(`knowledge/${p}: not in the catalog (knowledge/index.md)`);
}

function lintPointers(say) {
  for (const rel of walk('')) {
    if (APPEND_ONLY.test(rel)) continue;
    lines(read(rel)).forEach((line, i) => {
      for (const m of line.matchAll(POINTER)) say(`${rel}:${i + 1}: ${m[0]}: cite an overwritten file by § heading, not by line`);
    });
  }
}

function lintHeads(say, file, letter, shape) {
  if (!fs.existsSync(path.join(NOTES, file))) return;
  const ls = lines(read(file)), seen = new Map();
  ls.forEach((line, i) => {
    if (!ID_LIKE.test(line)) return;
    const where = `${file}:${i + 1}`;
    if (!line.startsWith(`## ${letter}-`) || !shape.test(line)) { say(`${where}: header shape: ${line.slice(0, 90)}`); return; }
    const id = line.slice(3).split(' ')[0];
    if (seen.has(id)) say(`${where}: ${id} again (first at line ${seen.get(id)})`); else seen.set(id, i + 1);
    // ⏳ goes last; a ⏳ in the id · date · ticket (· by) fields is part of a name (D-113A's ticket "⏳ review batch")
    const status = line.split(' · ').slice(letter === 'D' ? 4 : 3).join(' · ');
    if (status.includes('⏳') && !status.trimEnd().endsWith('⏳')) say(`${where}: ⏳ is not last`);
  });
  const last = ls.filter((l) => l.trim() !== '').pop();
  if (last !== '<!-- end -->') say(`${file}: the last line is not <!-- end -->`);
}

function entries(file, letter) {
  const out = [];
  for (const line of lines(read(file))) {
    if (line.startsWith(`## ${letter}-`)) out.push({ head: line, body: [line] });
    else if (out.length && line !== '<!-- end -->') out[out.length - 1].body.push(line);
  }
  return out;
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'lint') {
  const found = [];
  const say = (m) => found.push(m);
  lintPages(say);
  lintPointers(say);
  lintHeads(say, 'decisions.md', 'D', D_HEAD);
  lintHeads(say, 'lessons.md', 'L', L_HEAD);
  if (found.length) { console.log(found.join('\n')); process.exit(1); }
} else if (cmd === 'in-force') {
  const word = (arg || '').toLowerCase();
  let n = 0;
  for (const e of entries('decisions.md', 'D')) {
    const [id, , ticket, , ...rest] = e.head.slice(3).split(' · ');
    const status = rest.join(' · ');
    if (/^superseded/i.test(status)) continue;
    if (word && !e.body.join('\n').toLowerCase().includes(word)) continue;
    const dec = (e.body.find((l) => l.startsWith('Decision:')) || '').replace(/^Decision:\s*/, '');
    console.log(`${id} · ${ticket} · ${status.slice(0, 70)} · ${dec.slice(0, 110)}`);
    n++;
  }
  console.log(`(${n} in force${word ? ` holding "${arg}"` : ''}; one whole: show <id>)`);
} else if (cmd === 'show' && /^[DL]-\d{3}[A-Z]$/.test(arg || '')) {
  const e = entries(arg[0] === 'D' ? 'decisions.md' : 'lessons.md', arg[0]).find((x) => x.head.startsWith(`## ${arg} `));
  if (!e) { console.error(`build-memo-wiki: ${arg} not found`); process.exit(1); }
  console.log(e.body.join('\n').trimEnd());
} else {
  console.error('usage: node .claude/build-memo-wiki.js lint | in-force [word] | show <D-NNNX|L-NNNX>');
  process.exit(2);
}
