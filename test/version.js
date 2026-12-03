#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// The release tool's changelog rules (tools/version.js). A release's notes
// are its section of CHANGELOG.md alone (--notes), so --check refuses an
// undated section below the top one, whose lines no release's notes would
// hold; --tag refuses a version section that is below another or is not
// dated with a day no later than today; and a bump makes an undated top
// section the new version's instead of starting an empty one above it. The
// cases include the two slips of 2.1: 2.1.0 tagged under a heading with no
// date, and "## Unreleased" written above "## 2.1.1 (unreleased)", whose
// notes would have left its lines out.
//
//   node test/version.js
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { sections, changelogProblems, releaseProblems, startSection } = require('../tools/version.js');

const ROOT = path.join(__dirname, '..');
const results = [];
let failed = 0;
function test(name, fn) {
  try {
    fn();
    results.push(`✓ ${name}`);
  } catch (e) {
    failed++;
    results.push(`✗ ${name}\n  ${(e && e.message) || e}`);
  }
}

// A changelog of these sections, each heading on line 5, 9, 13 … when every
// section is a heading, a blank line and one line.
const log = (...parts) => `# Changelog\n\nWhat each release changed.\n\n${parts.join('\n\n')}\n`;
const RELEASED = '## 2.1.0 (2026-11-20)\n\n- Released.';
const never = () => false;
const DAY = '2026-12-03';

test('sections: the version and the date of each heading; a date that is not a day of the calendar is none', () => {
  const all = sections(log('## Unreleased\n\n- New.', '## 2.2.0 (unreleased)\n\n- A.', '## 2.1.0 \n\n- B.', '## 2.0.0 (2026-02-30)\n\n- C.', '## v1.0.0 (2026-10-19)\n\n- D.'));
  assert.deepStrictEqual(
    all.map((s) => [s.heading, s.line, s.v, s.date]),
    [
      ['## Unreleased', 5, null, null],
      ['## 2.2.0 (unreleased)', 9, '2.2.0', null],
      ['## 2.1.0', 13, '2.1.0', null],
      ['## 2.0.0 (2026-02-30)', 17, '2.0.0', null],
      ['## v1.0.0 (2026-10-19)', 21, '1.0.0', '2026-10-19'],
    ],
  );
});

test('--check: one undated section, at the top, is the work in progress', () => {
  assert.deepStrictEqual(changelogProblems(log('## Unreleased\n\n- New.', RELEASED)), []);
  assert.deepStrictEqual(changelogProblems(log('## 2.2.0 (unreleased)\n\n- New.', RELEASED)), []);
  assert.deepStrictEqual(changelogProblems(log('## 2.2.0 (2026-12-03)\n\n- New.', RELEASED)), []);
});

test('--check: an undated section below the top one is refused, with its line and where its lines go', () => {
  // 2.1.1: its notes, ## 2.1.1's section, would have left out the lines of "## Unreleased".
  const two = changelogProblems(log('## Unreleased\n\n- luccet.compile.', '## 2.1.1 (unreleased)\n\n- A fix.', RELEASED));
  assert.strictEqual(two.length, 1, two.join('\n'));
  assert.match(two[0], /^CHANGELOG\.md:9: "## 2\.1\.1 \(unreleased\)" is undated below the top section, .* "## Unreleased"$/);
  // 2.1.0: tagged with no date, then 2.1.1's section went above it.
  const undated = changelogProblems(log('## 2.1.1 (unreleased)\n\n- A fix.', '## 2.1.0 \n\n- Released.'));
  assert.strictEqual(undated.length, 1, undated.join('\n'));
  assert.match(undated[0], /^CHANGELOG\.md:9: "## 2\.1\.0" is undated below the top section/);
});

test("--tag: the version's section is the top one, dated with a day no later than today", () => {
  assert.deepStrictEqual(releaseProblems(log('## 2.2.0 (2026-12-03)\n\n- New.', RELEASED), '2.2.0', DAY), []);
  assert.deepStrictEqual(releaseProblems(log('## v2.2.0 (2026-12-01)\n\n- New.', RELEASED), '2.2.0', DAY), []);
  const refused = (text, v) => releaseProblems(text, v, DAY).join('\n');
  assert.match(refused(log('## 2.2.0 (unreleased)\n\n- New.', RELEASED), '2.2.0'), /^CHANGELOG\.md:5: "## 2\.2\.0 \(unreleased\)" is not dated; write the release's date, ## 2\.2\.0 \(YYYY-MM-DD\)$/);
  assert.match(refused(log('## 2.1.0 \n\n- Released.'), '2.1.0'), /"## 2\.1\.0" is not dated/);
  assert.match(refused(log('## 2.2.0 (2026-02-30)\n\n- New.', RELEASED), '2.2.0'), /is not dated/);
  assert.match(refused(log('## 2.2.0 (2026-12-04)\n\n- New.', RELEASED), '2.2.0'), /"## 2\.2\.0 \(2026-12-04\)" is dated after today, 2026-12-03$/);
  assert.match(refused(log('## Unreleased\n\n- Late.', '## 2.2.0 (2026-12-03)\n\n- New.', RELEASED), '2.2.0'), /^CHANGELOG\.md:5: "## Unreleased" is above ## 2\.2\.0, whose section alone is the release's notes; move its lines into ## 2\.2\.0$/);
  assert.match(refused(log(RELEASED), '2.2.0'), /^CHANGELOG\.md: no section for 2\.2\.0/);
});

test("bump: an undated top section, \"## Unreleased\" or the current version's never tagged, becomes the new version's, lines and all", () => {
  let r = startSection(log('## Unreleased\n\n- luccet.compile.', RELEASED), '2.2.0', '2.1.0', never);
  assert.strictEqual(r.adopted, '## Unreleased');
  assert.strictEqual(r.text, log('## 2.2.0 (unreleased)\n\n- luccet.compile.', RELEASED));
  // 2.1.1, never tagged, bumped to 2.2.0: its lines are 2.2.0's.
  r = startSection(log('## 2.1.1 (unreleased)\n\n- A fix.', RELEASED), '2.2.0', '2.1.1', never);
  assert.strictEqual(r.adopted, '## 2.1.1 (unreleased)');
  assert.strictEqual(r.text, log('## 2.2.0 (unreleased)\n\n- A fix.', RELEASED));
  assert.deepStrictEqual(changelogProblems(r.text), []);
});

test('bump: otherwise an empty section goes above the first, and what it would leave undated below is refused', () => {
  let r = startSection(log(RELEASED), '2.2.0', '2.1.0', never);
  assert.strictEqual(r.adopted, null);
  assert.strictEqual(r.text, log('## 2.2.0 (unreleased)\n\n- ', RELEASED));
  r = startSection('# Changelog\n', '0.1.0', '0.0.0', never);
  assert.strictEqual(r.text, '# Changelog\n\n## 0.1.0 (unreleased)\n\n- \n\n');
  // An undated section of a version that was tagged, or a heading that is
  // no release, is not taken over; under the new section, --check names it.
  r = startSection(log('## 2.1.1 (unreleased)\n\n- A fix.', RELEASED), '2.2.0', '2.1.1', (v) => v === '2.1.1');
  assert.strictEqual(r.adopted, null);
  assert.strictEqual(changelogProblems(r.text).length, 1);
  r = startSection(log('## Notes\n\n- Not a release.', RELEASED), '2.2.0', '2.1.0', never);
  assert.strictEqual(r.adopted, null);
  assert.strictEqual(changelogProblems(r.text).length, 1);
});

test("this repository's CHANGELOG.md: no undated section below the top one", () => {
  assert.deepStrictEqual(changelogProblems(fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8')), []);
});

console.log(results.join('\n'));
console.log(`\n${results.length - failed}/${results.length} release-tool checks pass`);
process.exit(failed ? 1 : 0);
