/* Makes a tiny git project with known history, so each tool can be asked questions we already know the answer to.
   Dates and names are fixed, so the commit ids never change. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function project(dir) {
  mkdirSync(dir, { recursive: true });
  let n = 0; const id = {};
  const git = (...a) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'Example', GIT_AUTHOR_EMAIL: 'example@example.invalid', GIT_COMMITTER_NAME: 'Example', GIT_COMMITTER_EMAIL: 'example@example.invalid', GIT_AUTHOR_DATE: `2026-01-0${n}T09:00:00Z`, GIT_COMMITTER_DATE: `2026-01-0${n}T09:00:00Z`, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' } }).trim();
  const put = (files) => { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t); } };
  const commit = (name, message, files) => { n++; put(files); git('add', '-A'); git('commit', '-qm', message); id[name] = git('rev-parse', 'HEAD'); };
  git('init', '-q', '-b', 'main');
  const test = (body) => `import assert from 'node:assert/strict';\nimport { fare } from './fare.mjs';\n${body}`;
  commit('start', 'A fare', { 'fare.mjs': 'export function fare(age) {\n  return 2;\n}\n', 'test.mjs': test('assert.equal(fare(30), 2);\n') });
  // Children free from here. The test asks about 30 and 5, never the edge at 16.
  commit('child', 'Children travel free', { 'fare.mjs': 'export function fare(age) {\n  if (age < 16) return 0;\n  return 2;\n}\n', 'test.mjs': test('assert.equal(fare(30), 2);\nassert.equal(fare(5), 0);\n') });
  // Nothing loads this file, so nothing can notice if it is wrong.
  commit('unseen', 'Add a late-night check', { 'late.mjs': 'export const late = (hour) => hour >= 23 || hour === 0;\n' });
  // Stands alone, so it comes out cleanly.
  commit('notes', 'Add notes', { 'NOTES.md': 'Fares are flat.\n' });
  // Changes the line "child" added, so "child" can no longer come out by itself. This one does test the edge.
  commit('edge', 'Free up to 18', { 'fare.mjs': 'export function fare(age) {\n  if (age < 18) return 0;\n  return 2;\n}\n', 'test.mjs': test('assert.equal(fare(30), 2);\nassert.equal(fare(5), 0);\nassert.equal(fare(17), 0);\nassert.equal(fare(18), 2);\n') });
  // The next commit needs this one, although git sees no clash.
  commit('helper', 'Add a rounding helper', { 'round.mjs': 'export const round = (n) => Math.round(n);\n' });
  commit('user', 'Use the rounding helper', { 'total.mjs': "import { round } from './round.mjs';\nexport const total = (n) => round(n * 2);\n", 'test.mjs': test("import { total } from './total.mjs';\nassert.equal(total(2), 4);\nassert.equal(fare(30), 2);\nassert.equal(fare(5), 0);\nassert.equal(fare(17), 0);\nassert.equal(fare(18), 2);\n") });
  // Adds a line each time it is run, so running it again counts everybody again.
  commit('tally', 'Count the passengers', { 'tally.mjs': "import { appendFileSync } from 'node:fs';\nfor (const age of [30, 5, 17]) appendFileSync('tally.txt', `${age}\\n`);\n" });
  return { dir, id };
}
