/* Lets Stryker plant the faults, in a project that already has it. It finds more than ours, and faster.
   What it says is then read with care: anything it skipped, timed out on or never tried is said, and never counted as noticed. */
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { edit, Moved, reason, shell } from './shared.mjs';

const CONFIG = /^\.?stryker(\.conf|\.config)?\.(json|js|mjs|cjs)$/, NAME = '@stryker-mutator/core';
const json = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return {}; } };
/* The folder you ran it from, and each one above it, no further than the top of the copy. */
const upTo = (copy, work) => { const out = []; for (let d = work; ; d = dirname(d)) { out.push(d); if (d === copy || d === dirname(d)) return out; } };

/* Does the project say it uses Stryker? */
export const listed = (copy, work) => upTo(copy, work).some((d) => { const p = json(join(d, 'package.json')); return p.devDependencies?.[NAME] ?? p.dependencies?.[NAME]; });
/* Is it really there, once the setup command has run? */
export function installed(copy, work) {
  for (const d of upTo(copy, work)) { const at = join(d, 'node_modules', NAME), p = json(join(at, 'package.json')), bin = p.bin?.stryker ?? p.bin; if (typeof bin === 'string') return { bin: join(at, bin), version: p.version, root: at }; }
}
export const isSettings = (file) => CONFIG.test(file.split('/').at(-1));

const WORDS = ['StringLiteral', 'ObjectLiteral'];
/* Where there are two settings files, the one Stryker itself would use. */
const rank = (f) => [f.startsWith('.'), !f.includes('.conf.'), ['json', 'js', 'mjs', 'cjs'].indexOf(f.split('.').at(-1))].reduce((n, x) => n * 10 + Number(x), 0);
/* A verdict on one of these is a verdict on the logic. Emptying a word or a whole function isn't. */
const LOGIC = /^(EqualityOperator|LogicalOperator|ArithmeticOperator|BooleanLiteral|ConditionalExpression)$/;
const quote = (s) => `'${s.replaceAll("'", `'\\''`)}'`, plain = (f) => f.replace(/[[\]*?{}()!]/g, (c) => `[${c}]`), clip = (s) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > 90 ? `${t.slice(0, 87)}...` : t; };
/* The place in a file that a fault takes, as two positions in its text. Stryker counts lines and columns from 1. */
const span = (text, { start, end }) => { const lines = text.split('\n'), at = ({ line, column }) => lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) + column - 1; return [at(start), at(end)]; };

/* lines: { file, line } for every line the commit added, file named from the top of the copy. */
export async function plant({ copy, work, found, lines, test, seconds }) {
  const report = join(copy, '..', 'faults.json'), [own, ...spare] = readdirSync(work).filter((f) => CONFIG.test(f)).sort((a, b) => rank(a) - rank(b)), ranges = new Map(), outside = new Set();
  for (const { file, line } of lines) {
    const f = relative(work, join(copy, file)); if (f.startsWith('..')) { outside.add(file); continue; }
    const r = ranges.get(f) ?? ranges.set(f, []).get(f), last = r.at(-1); if (last?.[1] === line - 1) last[1] = line; else r.push([line, line]);
  }
  // JavaScript ends a line at these two, and git doesn't, so the numbers wouldn't match.
  const odd = [...ranges.keys()].find((f) => /[\u2028\u2029]/.test(readFileSync(join(work, f), 'utf8'))); if (odd) return { failed: `${odd} has a line break in it that git doesn't count` };
  if (!ranges.size) return { failed: 'Nothing this change added is in the folder you ran it from' };
  // Its settings may say how to run the tests. They may not hide a fault, except in words and plain lists of values, which many projects leave out.
  const ours = { mutate: [...ranges].flatMap(([f, r]) => r.map(([a, b]) => `${plain(f)}:${a}-${b}`)), reporters: ['json'], jsonReporter: { fileName: report }, incremental: false, ignorers: [], ignorePatterns: [], tempDirName: '.stryker-tmp', cleanTempDir: 'always', ignoreStatic: false, dryRunOnly: false, inPlace: false, thresholds: { high: 80, low: 60, break: null }, logLevel: 'error', fileLogLevel: 'off' };
  // With no settings of its own, it uses your test command, one run at a time, as they may share a port.
  const base = own ? (own.endsWith('.json') ? `JSON.parse(readFileSync(${JSON.stringify(own)}, 'utf8'))` : `(await import(${JSON.stringify(`./${own}`)})).default`) : JSON.stringify({ testRunner: 'command', commandRunner: { command: test }, concurrency: 1 });
  const settings = 'prove-faults.config.mjs';
  // The setup command may have swapped this folder for one outside the copy, or left a link by this name.
  if (realpathSync(work) !== work) throw new Moved(work); rmSync(join(work, settings), { recursive: true, force: true });
  writeFileSync(join(work, settings), `import { readFileSync } from 'node:fs';\nconst base = ${base};\nif (!base || typeof base !== 'object') throw new Error('The Stryker settings here are not a plain object');\nconst { excludedMutations = [], ...mutator } = base.mutator ?? {};\nexport default { ...base, ...${JSON.stringify(ours)}, mutator: { ...mutator, excludedMutations: excludedMutations.filter((m) => ${JSON.stringify(WORDS)}.includes(m)) } };\n`);
  rmSync(report, { recursive: true, force: true }); // setup may have left a link by this name
  const ran = await shell(work, `${quote(process.execPath)} ${quote(found.bin)} run ${settings}`, seconds);
  if (ran.late) return { late: true, own, failed: `Stryker was still going after ${seconds} seconds` };
  if (!ran.ok) return { failed: `Stryker stopped: ${reason({ ...ran, out: ran.out.replace(/\x1b\[\d*m/g, '').replace(/^\d\d:\d\d:\d\d \(\d+\) (ERROR|WARN) \S+ /gm, '') }).replace(/\.$/, '')}` };
  if (!existsSync(report)) return { failed: 'Stryker ended without a report' };
  const files = json(report).files; if (!files) return { failed: "Stryker's report couldn't be read" };

  const out = { planted: [], late: [], broken: [], byComment: [], bySettings: 0, unknown: 0, judged: new Set(), own, spare, outside: [...outside] };
  const seen = new Map(Object.entries(files).map(([f, v]) => [relative(work, join(work, f)), v]));
  for (const [f, { mutants }] of seen) {
    if (f.startsWith('..')) { out.unknown += mutants.length; continue; } // A report can name a file outside the folder. Nothing there is ours to read or change.
    const path = join(work, f), text = readFileSync(path, 'utf8'), name = relative(copy, path);
    for (const m of mutants) {
      const [a, b] = span(text, m.location), where = `${name}:${m.location.start.line}`, one = { where, was: clip(text.slice(a, b)), became: clip(m.replacement ?? m.mutatorName) };
      if (['Killed', 'Survived', 'NoCoverage'].includes(m.status)) { if (LOGIC.test(m.mutatorName)) out.judged.add(`${name}:${a}-${b}`); out.planted.push({ ...one, noticed: m.status === 'Killed', ...(m.status === 'NoCoverage' ? { reached: false } : {}), at: m.replacement === undefined ? undefined : { path, a, b, put: m.replacement, around: /^(Equality|Logical|Arithmetic)Operator$/.test(m.mutatorName) } }); }
      else if (m.status === 'Timeout') out.late.push(where);
      else if (/^(Compile|Runtime)Error$/.test(m.status)) out.broken.push(where);
      else if (m.status === 'Ignored') { if (WORDS.includes(m.mutatorName) && m.statusReason === `Ignored because of excluded mutation "${m.mutatorName}"`) out.bySettings++; else out.byComment.push(where); }
      else out.unknown++;
    }
  }
  return out;
}

/* Stryker's word, checked with your own test command: some of the faults it says were noticed, and some it says weren't.
   The smallest edits first, as they are the hardest to notice, and a different line each time while there is one. Always in the same order. */
export async function doubt({ work, planted, test, seconds, parses }) {
  const out = { tried: 0, wrong: [], over: [] }, size = ({ at }) => Math.abs(at.put.length - (at.b - at.a)) * 1000 + at.b - at.a, order = (x, y) => size(x) - size(y) || (x.where + x.became < y.where + y.became ? -1 : 1);
  for (const [noticed, most] of [[true, 5], [false, 3]]) {
    const lines = new Map(); for (const p of planted.filter((p) => p.noticed === noticed && p.at).sort(order)) lines.set(p.where, [...(lines.get(p.where) ?? []), p]);
    const rows = [...lines.values()], queue = []; for (let n = 0; rows.some((r) => r[n]); n++) queue.push(...rows.map((r) => r[n]).filter(Boolean));
    for (let left = most; left && queue.length;) {
      const p = queue.shift(), was = readFileSync(p.at.path, 'utf8'), text = was.slice(0, p.at.a) + (p.at.around ? `(${p.at.put})` : p.at.put) + was.slice(p.at.b); if (!parses(p.at.path, was, text)) continue; // the brackets keep it the fault Stryker meant
      left--; edit(p.at.path, text); const r = await shell(work, test, seconds); edit(p.at.path, was);
      if (r.late) continue; if (noticed) out.tried++; if (r.ok === noticed) out[noticed ? 'wrong' : 'over'].push(p);
    }
  }
  return out;
}
