/* Reads code with the parser Stryker brings, so that a word, a comment or a type is never taken for logic. */
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';

const OPPOSITE = { '===': '!==', '!==': '===', '==': '!=', '!=': '==', '>=': '<', '<=': '>', '>': '<=', '<': '>=', '&&': '||', '||': '&&', '+': '-', '-': '+' };
const COMPARES = /^([=!]==?|[<>]=?)$/;
/* Parts of TypeScript that are still there when it runs. Everything else beginning with TS is only a type. */
const RUNS = /^TS(AsExpression|SatisfiesExpression|NonNullExpression|TypeAssertion|InstantiationExpression|Enum\w*|Module\w*|ParameterProperty|ExportAssignment)$/;

export function parser({ root }) {
  try { const at = createRequire(realpathSync(join(root, 'package.json'))); return createRequire(at.resolve('@stryker-mutator/instrumenter'))('@babel/parser'); } catch { return undefined; }
}

/* places: what we could change, each with the piece of code it belongs to. code: the lines that hold something that runs. Nothing at all if it can't be read. */
export function read(babel, copy, file) {
  const text = readFileSync(join(copy, file), 'utf8'), kind = extname(file), plugins = ['decorators-legacy', ...(/ts/.test(kind) ? ['typescript'] : []), ...(/^\.(jsx|tsx|js|mjs|cjs)$/.test(kind) ? ['jsx'] : [])]; let tree;
  try { tree = babel.parse(text, { sourceType: 'unambiguous', allowReturnOutsideFunction: true, tokens: true, plugins }); } catch { return undefined; }
  const rows = text.split('\n'), starts = [0]; for (const r of rows) starts.push(starts.at(-1) + r.length + 1);
  const places = [], quiet = new Set(), code = new Set(), lineOf = (pos) => { let lo = 0, hi = rows.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1; } return lo; };
  const place = (pos, length, put, node, within) => { const l = lineOf(pos), row = rows[l], at = pos - starts[l]; places.push({ file, line: l + 1, was: row.trim(), now: row.slice(0, at) + put + row.slice(at + length), owners: [node, within].filter(Boolean).map((n) => `${file}:${n.start}-${n.end}`) }); };
  const hush = (n) => { for (let l = lineOf(n.start); l <= lineOf(n.end - 1); l++) quiet.add(l); };
  const walk = (n, up, key) => {
    if (n.type.startsWith('TS') && !RUNS.test(n.type)) return hush(n);
    if (n.declare || n.type === 'ImportDeclaration' || n.importKind === 'type' || n.exportKind === 'type') return hush(n);
    if ((n.type === 'BinaryExpression' || n.type === 'LogicalExpression') && OPPOSITE[n.operator]) place(n.left.end + text.slice(n.left.end, n.right.start).replace(/\/\*[^]*?\*\/|\/\/.*/g, (c) => ' '.repeat(c.length)).indexOf(n.operator), n.operator.length, OPPOSITE[n.operator], n);
    if (n.type === 'BooleanLiteral') place(n.start, n.end - n.start, String(!n.value), n);
    if (n.type === 'NumericLiteral' && Number.isFinite(n.value) && !(key === 'key' && !up.computed)) place(n.start, n.end - n.start, String(n.value + 1), n, up.type === 'BinaryExpression' && COMPARES.test(up.operator) ? up : undefined);
    for (const [k, v] of Object.entries(n)) if (k !== 'loc' && k !== 'extra' && !/Comments$/.test(k)) for (const c of Array.isArray(v) ? v : [v]) if (typeof c?.type === 'string' && typeof c.start === 'number') walk(c, n, k);
  };
  walk(tree.program, {}, '');
  for (const t of tree.tokens) if (typeof t.type !== 'string' && /\w/.test(text.slice(t.start, t.end))) for (let l = lineOf(t.start); l <= lineOf(t.end - 1); l++) if (!quiet.has(l)) code.add(l + 1);
  return { places, code };
}
