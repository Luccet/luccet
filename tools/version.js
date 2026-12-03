#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Luccet's version, everywhere it is written. package.json holds it; the
// PLACES below repeat it (luccet.version in src/index.js, the README's
// cdn.luccet.dev folder, release series and major, the docs' examples of output), each
// found by the text around it. luccet.js is rebuilt from src/, not edited.
//
//   node tools/version.js                    list the places and what each says
//   node tools/version.js X.Y.Z              set the version everywhere, rebuild luccet.js
//   node tools/version.js patch|minor|major  the same, with the next version
//   node tools/version.js --check            exit 1 if a place disagrees with package.json (CI)
//   node tools/version.js --tag              tag the release: vX.Y.Z on a clean main that passes --check
//   node tools/version.js --notes            print CHANGELOG.md's section for the version (the release notes)
//
// The check also reads every file git tracks: one that names the version
// outside a place fails it, so a new mention is added to PLACES and the
// next bump cannot miss it. CHANGELOG.md is the exception, since it names
// every version (and so does test/version.js, whose changelogs test the
// rules below); it must hold a section for the current one instead, and a
// bump starts that section. A release's notes are its section alone, so
// only the top section may be undated: an undated one below it would keep
// its lines out of every release's notes. A bump makes an undated top
// section, "## Unreleased" or the current version's when that was never
// tagged, the new version's, instead of starting an empty one above it.
//
// --tag is the guard against a tag that does not match the version (which
// the release workflow would refuse, while jsDelivr serves the tag anyway,
// forever): it refuses a branch other than main, a working tree with
// changes, a place that disagrees, a changelog section that is missing,
// below another or not dated with a day no later than today, and a tag that
// already exists here or on origin. It creates an annotated tag and prints
// the push that starts the release.
//
// --notes makes the section's relative links absolute, since the release
// page resolves them against github.com: the documentation's go to the site,
// any other file's to the tag.
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

// [file, text]: {v} is the version, {xy} its release series (X.Y for X.Y.Z),
// {x} its major (X).
// `built` places are tools/concat.js's to write.
const PLACES = [
  ['package.json', '"version": "{v}"'],
  ['package-lock.json', '"name": "luccet",\n  "version": "{v}"'], // the root
  ['package-lock.json', '"name": "luccet",\n      "version": "{v}"'], // packages[""]
  ['src/index.js', "const version = '{v}';"],
  ['luccet.js', '// luccet.js {v}: built from src/', { built: true }],
  ['luccet.js', "const version = '{v}';", { built: true }],
  ['README.md', 'cdn.luccet.dev/v{v}/luccet.js'],
  ['README.md', 'use `v{xy}/` (the newest {xy}.x)'],
  ['README.md', '`v{x}/` (the newest {x}.x'],
  ['docs/api.html', "| engine | `'{v}'` |"],
  ['docs/api.html', "luccet.version;                    // → '{v}'"],
  ['docs/api.html', "as a string: `'{v}'`"],
  ['docs/publishing.html', '```text\nluccet {v}: '],
  ['docs/tools.html', '$ luccet --version\n{v}\n'],
  ['docs/tools.html', '"serverInfo": { "name": "luccet", "version": "{v}" }'],
  ['docs/tools.html', '"luccet": "{v}",'],
  ['index.html', 'is at version {v} (`luccet.version`'],
  ['index.html', 'Pin a release (`https://cdn.luccet.dev/v{v}/luccet.js`) to be sure; `v{xy}/` follows the fixes of a series.'],
  ['index.html', '`v{x}/` follows every release of a major'],
];

const CHANGELOG = 'CHANGELOG.md';
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
const series = (v) => v.split('.').slice(0, 2).join('.');
const major = (v) => v.split('.')[0];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const lineOf = (text, at) => text.slice(0, at).split('\n').length;

// A place's text as a regex, a group for each {v}, {xy} and {x}, in order.
function compile(text) {
  const kinds = [];
  const source = text
    .split(/(\{v\}|\{xy\}|\{x\})/)
    .map((part) => {
      if (part === '{v}') return kinds.push('v'), '(\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?)';
      if (part === '{xy}') return kinds.push('xy'), '(\\d+\\.\\d+)';
      if (part === '{x}') return kinds.push('x'), '(\\d+)';
      return esc(part);
    })
    .join('');
  return { re: new RegExp(source, 'dg'), kinds };
}

// Each place with what it says: [{file, text, built, found: [{line, values, spans}]}].
function places() {
  return PLACES.map(([file, text, o]) => {
    const { re, kinds } = compile(text);
    const body = fs.existsSync(path.join(ROOT, file)) ? read(file) : '';
    const found = [...body.matchAll(re)].map((m) => ({
      line: lineOf(body, kinds.length ? m.indices[1][0] : m.index),
      span: [m.index, m.index + m[0].length],
      values: kinds.map((kind, i) => ({ kind, value: m[i + 1], at: m.indices[i + 1] })),
    }));
    return { file, text, built: !!(o && o.built), found };
  });
}

// The files git tracks, or every file but node_modules/ and .git/ without git.
function tracked() {
  const r = spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' });
  if (r.status === 0) return r.stdout.split('\0').filter(Boolean);
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) e.name !== 'node_modules' && e.name !== '.git' && walk(rel);
      else out.push(rel);
    }
  };
  walk('');
  return out;
}

// What disagrees with version `v`: a place that says another version, or
// is gone, and a tracked file that names `v` outside every place.
function problems(v) {
  const out = [];
  const list = places();
  const covered = new Map(); // file -> spans
  for (const p of list) {
    if (!p.found.length) out.push(`${p.file}: no longer has ${JSON.stringify(p.text)}; update PLACES in tools/version.js`);
    for (const f of p.found) {
      if (!covered.has(p.file)) covered.set(p.file, []);
      covered.get(p.file).push(f.span);
      for (const x of f.values) {
        const want = x.kind === 'v' ? v : x.kind === 'xy' ? series(v) : major(v);
        if (x.value !== want) out.push(`${p.file}:${f.line}: says ${x.value}, not ${want}${p.built ? ' (run node tools/concat.js)' : ''}`);
      }
    }
  }
  if (fs.existsSync(path.join(ROOT, CHANGELOG))) {
    if (!changelogHas(v)) out.push(`${CHANGELOG}: no section for ${v}; add "## ${v}" with what the release changes`);
    out.push(...changelogProblems(read(CHANGELOG)));
  }
  const token = new RegExp(`(?<![\\d.])${esc(v)}(?!\\.?\\d)`, 'g');
  for (const file of tracked()) {
    if (file === CHANGELOG) continue; // names every version, by design
    if (file === 'test/version.js') continue; // changelogs to test the rules below on, which a bump must leave as they are
    if (file.startsWith('test/corpus/')) continue; // the cases' numbering (a claim numbered within its subsection) looks like a version and is not one
    let body;
    try {
      body = fs.readFileSync(path.join(ROOT, file));
    } catch {
      continue; // deleted but not yet staged
    }
    if (body.subarray(0, 8000).includes(0)) continue; // binary
    const text = body.toString('utf8');
    const spans = covered.get(file) || [];
    for (const m of text.matchAll(token)) {
      if (!spans.some(([a, b]) => m.index >= a && m.index < b)) out.push(`${file}:${lineOf(text, m.index)}: names ${v} where no place in tools/version.js is; add one, so a bump updates it`);
    }
  }
  return out;
}

// Whether CHANGELOG.md has a section for `v` (a "## v" heading).
function changelogHas(v) {
  return new RegExp(`^## v?${esc(v)}(?=\\s|$)`, 'm').test(read(CHANGELOG));
}

// The body of CHANGELOG.md's section for `v`: the release's notes.
function changelogSection(v) {
  const text = read(CHANGELOG);
  const m = new RegExp(`^## v?${esc(v)}(?=\\s|$).*\\n`, 'm').exec(text);
  if (!m) return null;
  const from = m.index + m[0].length;
  const next = text.slice(from).search(/^## /m);
  return text.slice(from, next < 0 ? text.length : from + next).trim();
}

// A changelog's sections, in order: [{heading, at, line, v, date}]. v is the
// version the heading names, null for "## Unreleased"; date is its
// "(YYYY-MM-DD)" when that is a day of the calendar, else null: a section
// not released yet.
function sections(text) {
  return [...text.matchAll(/^## .*$/gm)].map((m) => {
    const heading = m[0].trimEnd();
    const v = /^## v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)(?=\s|$)/.exec(heading);
    const d = /\((\d{4}-\d{2}-\d{2})\)$/.exec(heading);
    return { heading, at: m.index, line: lineOf(text, m.index), v: v ? v[1] : null, date: d && isDay(d[1]) ? d[1] : null };
  });
}

// Whether s, YYYY-MM-DD, is a day of the calendar: 2026-02-30 is not.
function isDay(s) {
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

// Today, YYYY-MM-DD, in local time: the day the maintainer dates a release.
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// What --check refuses in a changelog: an undated section below the top
// one. The release notes are one section (--notes), so its lines would be
// in no release's notes, as the lines of "## Unreleased" above an undated
// "## 2.1.1 (unreleased)" would have been.
function changelogProblems(text) {
  const all = sections(text);
  return all
    .slice(1)
    .filter((s) => !s.date)
    .map((s) => `${CHANGELOG}:${s.line}: "${s.heading}" is undated below the top section, so no release's notes hold its lines; write its release's date, (YYYY-MM-DD), or move its lines into "${all[0].heading}"`);
}

// What --tag refuses in a changelog for the release of `v` on `day`
// (YYYY-MM-DD): no section for v, a section above it, whose lines the notes
// would leave out, or v's not dated with a day no later than `day`.
function releaseProblems(text, v, day) {
  const all = sections(text);
  const own = all.find((s) => s.v === v);
  if (!own) return [`${CHANGELOG}: no section for ${v}; add "## ${v} (YYYY-MM-DD)" with what the release changes`];
  const out = [];
  if (all[0] !== own) out.push(`${CHANGELOG}:${all[0].line}: "${all[0].heading}" is above ## ${v}, whose section alone is the release's notes; move its lines into ## ${v}`);
  if (!own.date) out.push(`${CHANGELOG}:${own.line}: "${own.heading}" is not dated; write the release's date, ## ${v} (YYYY-MM-DD)`);
  else if (own.date > day) out.push(`${CHANGELOG}:${own.line}: "${own.heading}" is dated after today, ${day}`);
  return out;
}

// The notes' relative links, absolute: a page of the site (what the release
// workflow publishes) at package.json's homepage, any other file at the tag.
function absolute(notes, v) {
  const pkg = JSON.parse(read('package.json'));
  const site = pkg.homepage.replace(/\/?$/, '/');
  const repo = pkg.repository.url.replace(/^git\+/, '').replace(/\.git$/, '');
  return notes.replace(/\]\((?![a-z][a-z\d+.-]*:|#)([^)\s]+)\)/gi, (_, url) => `](${/^(?:index\.html|docs\/|examples\/)/.test(url) ? site : `${repo}/blob/v${v}/`}${url})`);
}

// The changelog with a section for `want`, unreleased, so the release notes
// have a place before the bump is committed. An undated top section,
// "## Unreleased" or `current`'s when tagged(current) is false, becomes it,
// lines and all; otherwise an empty one goes above the first section. The
// release's own commit dates it; --tag refuses it until then.
// -> {text, adopted: the heading it took over, or null}
function startSection(text, want, current, tagged) {
  const heading = `## ${want} (unreleased)`;
  const [top] = sections(text);
  if (top && !top.date && (top.v === null ? /^## unreleased$/i.test(top.heading) : top.v === current && !tagged(current)))
    return { text: text.slice(0, top.at) + heading + text.slice(top.at + top.heading.length), adopted: top.heading };
  const section = `${heading}\n\n- \n\n`;
  return { text: top ? text.slice(0, top.at) + section + text.slice(top.at) : `${text.replace(/\s*$/, '\n\n')}${section}`, adopted: null };
}

// git, here: its stdout, or null when it fails.
function git(args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  return r.status === 0 ? r.stdout : null;
}

// --tag: the annotated tag vX.Y.Z for the version everything says, once
// nothing can make the release workflow refuse it.
function tag(current) {
  const name = `v${current}`;
  const branch = (git(['rev-parse', '--abbrev-ref', 'HEAD']) || '').trim();
  if (branch !== 'main') fail([`on ${branch || 'no branch'}, not main; a release is tagged on main`]);
  const status = git(['status', '--porcelain']);
  if (status === null) fail(['git status failed; is this a repository?']);
  if (status.trim()) fail([`the working tree has changes; commit or stash them first:\n${status.trimEnd()}`]);
  const p = problems(current);
  if (p.length) fail(p, `Run node tools/version.js ${current} (or npm run bump) and commit, then tag.`);
  const notes = releaseProblems(read(CHANGELOG), current, today());
  if (notes.length) fail(notes, `Correct ${CHANGELOG}, commit it to main, then tag.`);
  if ((git(['tag', '-l', name]) || '').trim()) fail([`${name} already exists here; bump the version first`]);
  const remote = git(['ls-remote', '--tags', 'origin', `refs/tags/${name}`]);
  if (remote === null) console.log(`(origin could not be reached; ${name} was not checked there)`);
  else if (remote.trim()) fail([`${name} already exists on origin; bump the version first`]);
  const built = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'concat.js'), '--check'], { cwd: ROOT, encoding: 'utf8' });
  if (built.status !== 0) fail([`luccet.js is not the build of src/: ${(built.stdout + built.stderr).trim()}`]);
  const made = spawnSync('git', ['tag', '-a', name, '-m', name], { cwd: ROOT, encoding: 'utf8' });
  if (made.status !== 0) fail([`git tag failed: ${(made.stdout + made.stderr).trim()}`]);
  console.log(`✓ tagged ${name} on main (${(git(['rev-parse', '--short', 'HEAD']) || '').trim()})`);
  console.log(`Next: git push origin ${name}`);
  console.log('The release workflow runs every test, publishes the site and drafts the GitHub Release from CHANGELOG.md; read the draft, then publish it.');
}

// The version after `v`: a keyword, or one given.
function next(v, arg) {
  const [, x, y, z, pre] = SEMVER.exec(v).map((n, i) => (i >= 1 && i <= 3 ? Number(n) : n));
  if (arg === 'patch') return pre ? `${x}.${y}.${z}` : `${x}.${y}.${z + 1}`;
  if (arg === 'minor') return pre && z === 0 ? `${x}.${y}.0` : `${x}.${y + 1}.0`;
  if (arg === 'major') return pre && y === 0 && z === 0 ? `${x}.0.0` : `${x + 1}.0.0`;
  return arg.replace(/^v/, '');
}

// -1, 0 or 1; a pre-release comes before its release.
function compare(a, b) {
  const pa = SEMVER.exec(a);
  const pb = SEMVER.exec(b);
  for (let i = 1; i <= 3; i++) if (Number(pa[i]) !== Number(pb[i])) return Number(pa[i]) < Number(pb[i]) ? -1 : 1;
  if (pa[4] === pb[4]) return 0;
  if (!pa[4] || !pb[4]) return pa[4] ? -1 : 1;
  return pa[4] < pb[4] ? -1 : 1;
}

function fail(lines, hint) {
  for (const l of lines) console.log(`✗ ${l}`);
  if (hint) console.log(hint);
  process.exit(1);
}

function main() {
  const current = JSON.parse(read('package.json')).version;
  if (!SEMVER.test(current)) fail([`package.json: version "${current}" is not X.Y.Z or X.Y.Z-pre`]);
  const args = process.argv.slice(2);

  if (args.includes('--check')) {
    const p = problems(current);
    if (p.length) fail(p);
    console.log(`✓ every place says ${current}`);
    return;
  }

  if (args.includes('--tag')) {
    tag(current);
    return;
  }

  if (args.includes('--notes')) {
    const notes = changelogSection(current);
    if (notes === null) fail([`${CHANGELOG}: no section for ${current}`]);
    console.log(absolute(notes, current));
    return;
  }

  if (!args.length) {
    console.log(`luccet ${current} (package.json)`);
    for (const p of places()) {
      if (!p.found.length) console.log(`  ✗ ${p.file}: ${JSON.stringify(p.text)} not found`);
      for (const f of p.found) console.log(`  ${f.values.every((x) => x.value === (x.kind === 'v' ? current : x.kind === 'xy' ? series(current) : major(current))) ? '✓' : '✗'} ${p.file}:${f.line}  ${f.values.map((x) => x.value).join(', ')}`);
    }
    const p = problems(current);
    if (p.length) fail(p);
    return;
  }

  const want = next(current, args[0]);
  if (!SEMVER.test(want)) fail([`"${args[0]}" is not a version (X.Y.Z or X.Y.Z-pre) or patch, minor, major`]);
  if (compare(want, current) <= 0) fail([`${want} is not after ${current}`]);
  if ((git(['tag', '-l', `v${want}`]) || '').trim()) fail([`v${want} is already a tag; give the next free version instead (git tag -l)`]);
  const before = problems(current);
  if (before.length) fail(before, `Fix these first, so that the bump leaves no ${current} behind.`);
  // The changelog as the bump leaves it, decided before anything is written:
  // an undated top section it does not take over would end up below the new
  // one, its lines in no release's notes.
  const log = fs.existsSync(path.join(ROOT, CHANGELOG)) && !changelogHas(want) ? startSection(read(CHANGELOG), want, current, (v) => !!(git(['tag', '-l', `v${v}`]) || '').trim()) : null;
  const [top] = log && !log.adopted ? sections(read(CHANGELOG)) : [];
  if (top && !top.date) fail([`${CHANGELOG}:${top.line}: "${top.heading}" is undated, and ## ${want} would go above it, where no release's notes hold its lines; write its release's date, (YYYY-MM-DD), or rename it "## Unreleased" to make its lines ${want}'s`]);

  // Each place's values, last first so that earlier offsets hold.
  const edits = new Map(); // file -> [[start, end, text]]
  for (const p of places()) {
    if (p.built) continue;
    for (const f of p.found)
      for (const x of f.values) {
        if (!edits.has(p.file)) edits.set(p.file, []);
        edits.get(p.file).push([x.at[0], x.at[1], x.kind === 'v' ? want : x.kind === 'xy' ? series(want) : major(want)]);
      }
  }
  for (const [file, list] of edits) {
    let text = read(file);
    for (const [a, b, value] of list.sort((l, r) => r[0] - l[0])) text = text.slice(0, a) + value + text.slice(b);
    fs.writeFileSync(path.join(ROOT, file), text);
  }
  const build = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'concat.js')], { cwd: ROOT, encoding: 'utf8' });
  if (build.status !== 0) fail([`tools/concat.js failed: ${build.stdout}${build.stderr}`]);
  if (log) fs.writeFileSync(path.join(ROOT, CHANGELOG), log.text);
  const after = problems(want);
  if (after.length) fail(after);

  const fill = log && !log.adopted;
  const said = !log ? '' : log.adopted ? `; ${CHANGELOG}'s "${log.adopted}" is now ## ${want} (unreleased)` : `; ${CHANGELOG} has a new section to fill`;
  console.log(`luccet ${current} → ${want}: ${[...edits.keys(), 'luccet.js'].join(', ')}${said}`);
  console.log(`Next: ${fill ? `write the ${want} section of ${CHANGELOG}, ` : ''}npm test, commit; on the release's day date the section, and once it is on main: npm run tag, then git push origin v${want}`);
  console.log('npm run tag refuses a tag the release workflow would: a dirty tree, a place that disagrees, a changelog section undated or below another, a tag that exists.');
}

if (require.main === module) main();

// The changelog's rules, for test/version.js.
module.exports = { sections, changelogProblems, releaseProblems, startSection };
