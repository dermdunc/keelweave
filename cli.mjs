#!/usr/bin/env node
/* The handle. It finds a tool and gets out of the way: each one also works without it. */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url)), c = JSON.parse(readFileSync(join(root, 'catalog.json'), 'utf8')), [name, ...rest] = process.argv.slice(2);
const t = c.tools.find((x) => x.name === name), wide = Math.max(...c.tools.map((x) => x.name.length)) + 3;
if (t) { const p = spawn(process.execPath, [join(root, t.program), ...rest], { stdio: 'inherit' }); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => p.kill(s)); p.on('close', (code) => { process.exitCode = code ?? 2; }); }
else if (name === 'list' && rest.includes('--json')) console.log(JSON.stringify(c));
else if (!name || ['list', '--help', '-h'].includes(name)) console.log(`${c.name}, by ${c.by}. ${c.line}\n\n${c.tools.map((x) => `  ${x.name.padEnd(wide)}${x.asks} (${x.status})`).join('\n')}\n\n  ${c.command} <tool> --help      how to use one\n  ${c.command} list --json        everything above, for an agent\n\nExit codes, the same for every tool: ${c.exits}`);
else if (rest.includes('--json')) (await import('./shared/shared.mjs')).answer(true, c.command, 2, { summary: `There is no tool called "${name}"`, next: `Run ${c.command} list --json to see them.` });
else { console.error(`There is no tool called "${name}". There is: ${c.tools.map((x) => x.name).join(', ')}`); process.exitCode = 2; }
