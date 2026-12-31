#!/usr/bin/env node
/* A worked example of joining the tools: ask each one that fits about one commit, one after the other, and give one answer.
   Copy it and change it. The tools don't know it exists. */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { facts, helper, tool } from '../shared/shared.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), { tools } = JSON.parse(readFileSync(join(root, 'catalog.json'), 'utf8'));
const HELP = `before-merge: ask the tools about one commit, and give one answer

  node harness/before-merge.mjs [commit] --test "<command>" [--do "<command>"] [--setup "<command>"] [--timeout 120] [--json]

  --do    a command that must be safe to repeat. Without it, "twice" is left folded away

Example: node harness/before-merge.mjs HEAD --test "npm test"

The worst answer wins: asked wrongly, then found, then unsure, then passed.`;

await tool('before-merge', HELP, { do: { type: 'string' } }, async (commit, o, say) => {
  const flags = ['test', 'setup', 'timeout'].flatMap((k) => (o[k] ? [`--${k}=${o[k]}`] : []));
  const got = [];
  // One at a time: two runs of the same tests may want the same port.
  const open = tools.filter((t) => !t.needs || o[t.needs]), folded = tools.filter((t) => !open.includes(t));
  for (const t of open) got.push(await new Promise((ok, no) => helper(execFile(process.execPath, [join(root, t.program), '--json', ...flags, ...(t.needs ? [`--${t.needs}=${o[t.needs]}`] : []), '--', commit], { maxBuffer: 1e8 }, (_, out) => { try { ok([t.name, JSON.parse(out)]); } catch { no(new Error(`${t.name} gave no answer`)); } }))));
  // Somebody may commit while the tools run. If two of them judged different commits, say which judged which.
  const parts = got.flatMap(([n, a]) => Object.entries(a.judged).map(([as, id]) => [n, as, id]));
  for (const [n, as, id] of parts) facts.judged[parts.some(([, x, y]) => x === as && y !== id) ? `${as} (${n})` : as] = id;
  const { stryker } = Object.assign({}, ...got.map(([, a]) => a.versions)); if (stryker) facts.versions.stryker = stryker;
  const exit = [2, 1, 3, 0].find((e) => got.some(([, a]) => a.exit === e)), said = got.filter(([, a]) => a.exit === exit);
  say(exit, {
    summary: got.map(([n, a]) => `${n}: ${a.summary}`).join(' '), next: said.map(([n, a]) => `${n}: ${a.next}`).join(' '),
    findings: got.flatMap(([n, a]) => a.findings.map((f) => ({ tool: n, ...f }))), notChecked: [...folded.map((t) => `${t.name}: not asked. It needs --${t.needs}`), ...got.flatMap(([n, a]) => a.notChecked.map((x) => `${n}: ${x}`))], tools: Object.fromEntries(got),
  });
});
