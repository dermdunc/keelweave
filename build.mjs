#!/usr/bin/env node
/* One source, every reader. Writes the skills, plugins, catalog, page, agent text and README table from each tool.json.
     node build.mjs           write them
     node build.mjs --check   exit 1 if any is out of date */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { project } from './demo/project.mjs';
import { page } from './site.mjs';

const root = fileURLToPath(new URL('.', import.meta.url)), read = (...p) => readFileSync(join(root, ...p), 'utf8'), json = (...p) => JSON.parse(read(...p)), pretty = (x) => `${JSON.stringify(x, null, 2)}\n`;
const b = json('brand.json'), planned = json('planned.json'), order = ['undo', 'prove', 'twice'], rank = (n) => (order.indexOf(n) + 1 || 99);
const tools = readdirSync(join(root, 'tools'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => json('tools', d.name, 'tool.json')).sort((x, y) => rank(x.name) - rank(y.name) || x.name.localeCompare(y.name));
// Every tool has the shared version, unless its own tool.json names one. That is what lets one be released by itself later.
const version = (t) => t.version ?? b.version;
const full = (t) => `${b.id}-${t.name}`, skill = (t) => `tools/${t.name}/skills/${full(t)}`, program = (t) => `${skill(t)}/scripts/${t.name}.mjs`;
const go = (file, args, cwd) => new Promise((ok) => execFile(process.execPath, [file, ...args], { cwd, encoding: 'utf8' }, (_, out) => ok(out.trim())));
const EXITS = '0 passed, 1 found something, 2 asked wrongly, 3 unsure (not a pass)', out = {};

const stamp = (v) => `/* Written by build.mjs, so that every answer can say what gave it. */\nexport const TOOLKIT = ${pretty({ name: b.command, version: v }).trim()};\n`;
// The tools need these before they can be run for the page.
const first = [['shared/version.mjs', stamp(b.version)], ...tools.flatMap((t) => [[`${skill(t)}/scripts/shared.mjs`, read('shared', 'shared.mjs')], [`${skill(t)}/scripts/version.mjs`, stamp(version(t))]])];
for (const [f, text] of first) { out[f] = text; if (existsSync(join(root, f)) && read(f) === text) continue; if (process.argv.includes('--check')) { console.error(`Out of date. Run: node build.mjs\n${f}`); process.exit(1); } writeFileSync(join(root, f), text); console.log(`Wrote: ${f}`); }

// What the page shows is what the tools really said, just now, about the little project in demo/.
// Only the version numbers are left out. They'd differ on another computer, and the page would look out of date there.
const plain = (t, s) => s.replaceAll(`${b.command} ${version(t)}, node ${process.version}`, `${b.command} and node, as you have them`).replaceAll(`"${version(t)}"`, '"yours"').replaceAll(`"${process.version}"`, '"yours"');
const dir = mkdtempSync(join(tmpdir(), 'demo-')), demos = {}, help = {};
try {
  const { dir: at, id } = project(join(dir, 'project'));
  await Promise.all(tools.map(async (t) => { const args = [id[t.demo.commit], ...(t.demo.args ?? ['--test', 'node test.mjs'])], f = join(root, program(t)); const [person, agent, h] = await Promise.all([go(f, args, at), go(f, [...args, '--json'], at), go(f, ['--help'], at)]); demos[t.name] = { asked: `${b.command} ${t.name} ${args[0].slice(0, 7)} ${args.slice(1).map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`, person: plain(t, person), agent: plain(t, JSON.stringify(JSON.parse(agent), null, 2)) }; help[t.name] = h; }));
} finally { rmSync(dir, { recursive: true, force: true }); }

const cap = (s) => s[0].toUpperCase() + s.slice(1), ready = (t) => `**${cap(t.status)}.** ${t.statusNote}`;
const doc = (t) => `# ${b.command} ${t.name}

**${t.asks}** ${t.how}

${ready(t)}

\`\`\`
${help[t.name]}
\`\`\`

## What it can't tell you

${t.cannot.map((c) => `- ${c}`).join('\n')}

## What it looks like

${t.demo.says}

\`\`\`
$ ${demos[t.name].asked}
${demos[t.name].person}
\`\`\`
`;

for (const t of tools) {
  out[`${skill(t)}/SKILL.md`] = `---
name: ${full(t)}
description: ${t.asks} ${t.how} Use when ${t.when}. Not for ${t.notFor}.
compatibility: Needs git and Node 22 or newer, on macOS or Linux.
---

# ${t.asks}

${ready(t)}

Run the program beside this file, from inside the project being asked about:

\`\`\`bash
node <this folder>/scripts/${t.name}.mjs <commit> ${t.flags ?? '--test "<the project\'s test command>"'} --json
\`\`\`

- Find the test command in the project. If it doesn't name one, ask the person, or say which one you chose and why. If packages must be installed first, add \`--setup "npm ci"\`, or whatever the project uses.
- ${t.flags ? 'Every command you give it runs' : '\`--test\` and \`--setup\` run'} with your permissions. Don't use this on code the person wouldn't run themselves.
- \`--help\` lists every flag.

## Reading the answer

Exits: ${EXITS}.

1. Tell the person \`summary\`, then each of \`findings\`.
${t.reading ? `2. ${t.reading}\n3` : '2'}. **Always tell them \`notChecked\`**, even on a pass.
${t.reading ? 4 : 3}. Exit 3 means nobody knows yet. Never report it as a pass.
${t.reading ? 5 : 4}. \`next\` is a suggestion. Ask before changing their project.
${t.reading ? 6 : 5}. If the answer will be kept or passed on, keep \`asked\`, \`judged\` and \`versions\` with it, so that somebody else can get it again.
`;
  out[`tools/${t.name}/.claude-plugin/plugin.json`] = pretty({ name: full(t), version: version(t), description: `${t.asks} ${t.how}`, author: { name: b.owner } });
  out[`tools/${t.name}/README.md`] = doc(t);
  out[`site/tools/${t.name}.md`] = doc(t);
}
out['.claude-plugin/marketplace.json'] = pretty({ name: b.command, owner: { name: b.owner }, description: b.says, plugins: tools.map((t) => ({ name: full(t), source: `./tools/${t.name}`, description: t.asks })) });
out['catalog.json'] = pretty({ contract: 1, id: b.id, command: b.command, name: b.name, by: b.owner, line: b.line, says: b.says, version: b.version, exits: EXITS, tools: tools.map((t) => ({ name: t.name, version: version(t), asks: t.asks, how: t.how, when: t.when, notFor: t.notFor, cannot: t.cannot, needs: t.needs, run: t.run, status: t.status, statusNote: t.statusNote, program: program(t), skill: skill(t) })) });
out['package.json'] = read('package.json').replace(/("version": ")[^"]*/, (_, x) => x + b.version);
out['site/llms.txt'] = `# ${b.name}, by ${b.owner}

> ${b.line} ${b.says}

Every tool takes the same flags, gives the same exits and answers with the same JSON. Exits: ${EXITS}. Every answer has \`notChecked\`: pass it on.

Not on npm. From a copy of the repository: \`node cli.mjs list --json\`.

## Tools

${tools.map((t) => `- [${b.command} ${t.name}](tools/${t.name}.md) (${t.status}): ${t.asks} ${t.how}`).join('\n')}

## Not released yet

${planned.map((p) => `- ${p.name}: ${p.asks}`).join('\n')}
`;
out['site/index.html'] = page({ b, tools, planned, demos });
out['README.md'] = read('README.md').replace(/(<!-- built:tools -->\n)[\s\S]*?(<!-- \/built:tools -->)/, (_, x, y) => `${x}| Tool | What it asks | How ready |\n|---|---|---|\n${tools.map((t) => `| [\`${b.command} ${t.name}\`](tools/${t.name}/README.md) | ${t.asks} | ${cap(t.status)} |`).join('\n')}\n${y}`);

const stale = Object.entries(out).filter(([f, t]) => !existsSync(join(root, f)) || read(f) !== t).map(([f]) => f);
if (process.argv.includes('--check')) { if (stale.length) { console.error(`Out of date. Run: node build.mjs\n${stale.join('\n')}`); process.exitCode = 1; } else console.log(`${Object.keys(out).length} built files are up to date`); }
else { for (const f of stale) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), out[f]); } console.log(stale.length ? `Wrote:\n${stale.join('\n')}` : 'Nothing to change'); }
