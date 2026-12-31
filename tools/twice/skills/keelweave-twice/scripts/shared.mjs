/* What every tool shares: the flags, the exits, the shape of an answer, and a throwaway copy to work in.
   build.mjs copies this file into each skill folder, because a skill installer takes only that folder. Edit it in shared/. */
import { execFileSync, spawn } from 'node:child_process';
import { closeSync, constants, existsSync, fstatSync, ftruncateSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TOOLKIT } from './version.mjs';

export const STATES = ['passed', 'found', 'usage', 'unsure'];
export const EXITS = `Exit codes, the same for every tool:
  0  passed   nothing found, in what was checked
  1  found    something to look at
  2  usage    asked wrongly, or it couldn't start
  3  unsure   it couldn't tell. This is not a pass`;

/* What somebody else needs to get this answer again: the commits it judged, by their whole ids, and what did the judging. */
export const facts = { judged: {}, versions: {} };
/* Turns a name like HEAD into a whole commit id, and puts it in the answer. as: the part it played. */
export function judge(cwd, name, as = 'commit') { return (facts.judged[as] = commitId(cwd, name)); }
/* The arguments as they were given, quoted so that they can be pasted into a shell. */
const asked = (tool) => [tool, ...process.argv.slice(2)].map((a) => (/^(?!=)([\w./:=@%+,-]|(?<=\w)~)+$/.test(a) ? a : `'${a.replaceAll("'", `'\\''`)}'`)).join(' ');
/* An answer gets passed around, and where somebody's home folder is belongs to them. Only what they typed is left as it was. */
const HOMES = [homedir(), (() => { try { return realpathSync(homedir()); } catch { return ''; } })()].filter((h) => h.length > 1);
// A short one, such as /root, can also be the middle of a longer path, and that has to stay as it is.
const PLACES = HOMES.map((h) => new RegExp(`${h.lastIndexOf('/') ? '' : '(?<![\\w.-])'}${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'g'));
const away = (x, key) => (key === 'asked' ? x : typeof x === 'string' ? PLACES.reduce((s, p) => s.replace(p, '~'), x) : Array.isArray(x) ? x.map((y) => away(y)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, away(v, k)])) : x);

/* A file name, a commit message or a test can hold characters that move the cursor, hide text or start a new line, and so forge an answer. Those are shown, not sent. */
const ODD = /(?![\ufe00-\ufe0f])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/gu, code = (s) => s.split('').map((c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`).join('');
/* A long gap could push words onto a line of their own. */
const plain = (x) => (typeof x === 'string' ? x.replace(/\t/g, ' ').replace(ODD, code).replace(/\s{3,}/g, ' ') : Array.isArray(x) ? x.map(plain) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, plain(v)])) : x);

export function answer(json, tool, exit, said) {
  const { summary, next, findings = [], notChecked = [], ...rest } = away(json ? said : plain(said)), versions = { [TOOLKIT.name]: TOOLKIT.version, node: process.version, ...facts.versions };
  const a = { contract: 1, tool, state: STATES[exit], exit, summary, findings, notChecked, next, ...rest, asked: asked(tool), judged: facts.judged, versions };
  if (json) console.log(JSON.stringify(a).replace(ODD, code));
  else {
    const shown = plain(versions);
    console.log(`${tool}: ${a.state.toUpperCase()}. ${summary}`);
    for (const f of findings) console.log(`  - ${f.tool ? `[${f.tool}] ` : ''}${f.where ? `${f.where}  ` : ''}${f.what}`);
    const caught = rest.planted?.filter((p) => p.noticed) ?? []; if (caught.length) console.log(`\nPlanted, and noticed:\n${caught.slice(0, 12).map((p) => `  - ${p.where}  ${p.became}`).join('\n')}${caught.length > 12 ? `\n  and ${caught.length - 12} more` : ''}`);
    if (notChecked.length) console.log(`\nNot checked:\n${notChecked.map((n) => `  - ${n}`).join('\n')}`);
    console.log(`\nNext: ${next}`);
    const list = (o) => Object.entries(o).map((e) => e.join(' ')).join(', ');
    console.log(`\nTo get this answer again:\n  asked     ${plain(a.asked)}\n  judged    ${list(a.judged) || 'no commit'}\n  versions  ${list(shown)}`);
  }
  process.exitCode = exit;
}

/* Runs a tool's main function. Anything it throws becomes exit 2, never a pass.
   The answer is printed last, once the copies are gone, so there is only ever one. */
export async function tool(name, help, options, main) {
  const json = process.argv.slice(2).some((a) => a.startsWith('--json')); let said;
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { help: { type: 'boolean', short: 'h' }, json: { type: 'boolean' }, test: { type: 'string' }, setup: { type: 'string' }, timeout: { type: 'string', default: '120' }, ...options } });
    if (values.help) return console.log(`${help}\n\n${EXITS}`);
    if (positionals.length > 1) throw new Error(`One commit at a time. Got: ${positionals.join(' ')}`);
    values.timeout = whole('--timeout', values.timeout, 1, 3600); for (const k of ['test', 'setup']) values[k] = values[k]?.trim();
    // A full path to the project would run, or change, the real one and not the copy.
    const tops = new Set([process.cwd(), process.env.PWD, (() => { try { return where(process.cwd(), '--show-toplevel'); } catch { return ''; } })()].filter((p) => p?.length > 1));
    for (const k of ['do', 'look', 'test', 'setup']) for (const p of tops) if (new RegExp(`(?<![\\w./-])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.-])`).test(values[k] ?? '')) throw new Error(`--${k} names this project's own folder, so it would use the real one and not the copy. Give the path from here instead`);
    await main(positionals[0] ?? 'HEAD', values, (exit, a) => { said = [exit, a]; });
    if (!said) throw new Error('It ended without an answer');
  } catch (e) { said = [2, { summary: String(e.message).trim().split('\n')[0], next: `Run ${name} --help, correct the command, and run it again.` }]; }
  answer(json, name, ...said);
}
export function whole(flag, text, low, high) { const n = Number(text); if (!Number.isInteger(n) || n < low || n > high) throw new Error(`${flag} needs a whole number from ${low} to ${high}`); return n; }

const clean = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && k !== 'NODE_TEST_CONTEXT'));
/* The same, with something to read. A long list of files doesn't fit in the arguments. */
export function tell(cwd, input, ...args) { return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.quotePath=false', '-c', 'diff.relative=false', '-c', 'core.fsmonitor=false', ...args], { cwd, input, encoding: 'utf8', maxBuffer: 1e8, env: clean(), stdio: ['pipe', 'pipe', 'pipe'] }); }
export const git = (cwd, ...args) => tell(cwd, '', ...args);
export function commitId(cwd, name) { try { return git(cwd, 'rev-parse', '--verify', '--quiet', '--end-of-options', `${name}^{commit}`).trim(); } catch { throw new Error(`There is no commit called ${name} here`); } }
export const parents = (cwd, commit) => git(cwd, 'rev-list', '--parents', '-n', '1', commit).trim().split(' ').slice(1);

/* What is here and in no commit. Nothing looks at it, and it's easy to forget. Asked without touching git's own files. */
export function uncommitted(cwd) { const n = git(cwd, '--no-optional-locks', 'status', '--porcelain', '-z').split('\0').filter(Boolean).length; return n ? [`Work you have not committed. There is some here now, and it was left out.`] : []; }
/* A shallow clone's oldest commit looks as if it added everything. */
export function cutOff(cwd, commit) { const f = resolve(cwd, git(cwd, 'rev-parse', '--git-path', 'shallow').trim()); return existsSync(f) && readFileSync(f, 'utf8').includes(commit); }

const folders = new Set(), groups = new Set(), helpers = new Set();
/* A program this one started, which must stop when this one is stopped. */
export function helper(child) { helpers.add(child); child.once('close', () => helpers.delete(child)); return child; }
const kill = (g) => { try { process.kill(-g, 'SIGKILL'); } catch {} groups.delete(g); };
/* Every mounted disk. Asked for by its whole path, as PATH may leave it out. */
function mounted() { try { return readFileSync('/proc/self/mounts', 'utf8').replaceAll('\\040', ' '); } catch {} for (const m of ['/sbin/mount', '/bin/mount', '/usr/bin/mount']) try { return execFileSync(m, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch {} }
function remove(dir) {
  // A disk that a test left mounted in here is somebody's real files.
  const mounts = mounted(); if (mounts === undefined || mounts.includes(` ${dir}/`)) { console.error(mounts === undefined ? `Couldn't tell whether a disk is mounted in ${dir}, so that folder was left there.` : `A disk is still mounted in ${dir}, so that folder was left there.`); folders.delete(dir); return; }
  const go = () => rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  // Only folders are opened up, and only files with no other name are unlocked: a file here may be the same one as a file outside.
  const mac = process.platform === 'darwin', ways = [[dir, '-type', 'd', ...(mac ? ['-exec', 'chflags', 'nouchg', '{}', ';'] : []), '-exec', 'chmod', 'u+rwx', '{}', ';'], ...(mac ? [[dir, '-type', 'f', '-links', '1', '-exec', 'chflags', 'nouchg', '{}', '+']] : [])];
  try { go(); } catch { for (const a of ways) try { execFileSync('find', a, { stdio: 'ignore' }); } catch {} try { go(); } catch {} }
  folders.delete(dir);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { for (const h of helpers) h.kill('SIGTERM'); [...groups].forEach(kill); [...folders].forEach(remove); process.exit(130); });

/* Changes a file in the copy. Setup and tests are ordinary code, and may have put a link to a real file in its place since we last looked. So this looks every time, and never writes to a file that is somewhere else too. */
export class Moved extends Error {}
export function edit(path, text) {
  // Opened first and looked at after, so that what was looked at is what gets written.
  let f; try { f = openSync(path, constants.O_WRONLY | constants.O_NOFOLLOW); } catch { throw new Moved(path); }
  try {
    const s = fstatSync(f), now = lstatSync(path), safe = s.isFile() && s.nlink === 1 && s.ino === now.ino && s.dev === now.dev && realpathSync(path) === path && [...folders].some((d) => path.startsWith(join(d, 'copy') + sep));
    if (!safe) throw new Moved(path); ftruncateSync(f); writeFileSync(f, text);
  } catch (e) { throw e instanceof Moved || e.code === 'ENOSPC' ? e : new Moved(path); } finally { closeSync(f); }
}
/* What git says, without the line ending it adds. A folder's name may end in a space. */
export const where = (cwd, what) => git(cwd, 'rev-parse', what).replace(/\r?\n$/, '');

/* A throwaway clone at one commit, with no way back to the project. The project itself is only read.
   use(copy, work): work is the folder in the copy that matches where you ran the tool. */
export async function box(cwd, commit, use) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'tool-'))), copy = join(dir, 'copy'); folders.add(dir);
  try {
    git(cwd, 'clone', '--quiet', '--no-hardlinks', '--no-checkout', '--template=', '--origin', 'origin', '--', where(cwd, '--show-toplevel'), copy);
    git(copy, 'remote', 'remove', 'origin');
    // Rules for files that are kept on this computer only. A clone leaves them behind. Nothing of the project's has run yet, so this folder is ours.
    const rules = resolve(cwd, git(cwd, 'rev-parse', '--git-path', 'info/attributes').replace(/\r?\n$/, '')); if (existsSync(rules)) { mkdirSync(join(copy, '.git', 'info')); writeFileSync(join(copy, '.git', 'info', 'attributes'), readFileSync(rules), { flag: 'wx' }); }
    git(copy, 'checkout', '--quiet', '--detach', commit);
    return await use(copy, join(copy, where(cwd, '--show-prefix')));
  } finally { remove(dir); }
}

/* Runs the project's own command. It is ordinary code with your permissions: the copy is not a fence.
   When the command ends, or its time does, whatever it left running in its group is stopped.
   peek, if given, freezes it every few milliseconds to have a look, and stops it there and then if it says so.
   spin, if given, is asked without pause and without freezing, for things that last microseconds. */
export function shell(cwd, command, seconds, peek, spin) {
  if (!existsSync(cwd)) return Promise.resolve({ ok: false, late: false, gone: true, out: 'The folder you ran this from is not in that version' });
  return new Promise((done) => {
    const p = spawn('/bin/sh', ['-c', command], { cwd, detached: true, env: { PYTHONDONTWRITEBYTECODE: '1', ...clean(), CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }); let all = '', long = false, late = false, ended = false, left = false; groups.add(p.pid);
    for (const s of [p.stdout, p.stderr]) s.setEncoding('utf8').on('data', (d) => { all += d; if (all.length > 20_000) long = true; if (all.length > 4e6) all = all.slice(-2e6); });
    const finish = (ok) => { if (ended) return; ended = true; clearTimeout(t); const busy = left && signal(0); kill(p.pid); p.stdout.destroy(); p.stderr.destroy(); p.unref(); const say = () => done({ ok: ok && !late, late, long, busy, all, out: all.slice(-20_000).trim() }); if (!spin || left) say(); else { p.once('exit', say); setTimeout(say, 1000); } };
    const t = setTimeout(() => { late = true; finish(false); }, seconds * 1000);
    const signal = (s) => { try { process.kill(-p.pid, s); return true; } catch { return false; } };
    // A look at a big project is slow, so then it looks less often, and the command still gets most of the time.
    const look = () => { if (ended || !signal('SIGSTOP')) return; const from = Date.now(); if (peek()) { late = true; finish(false); } else { signal('SIGCONT'); setTimeout(look, Math.max(3, 4 * (Date.now() - from))); } }; if (peek) setTimeout(look, 3);
    const turn = () => { for (const from = Date.now(); !ended && Date.now() - from < 15;) if (spin()) { late = true; return finish(false); } if (!ended) setImmediate(turn); }; if (spin) turn();
    p.on('error', (e) => { all = e.message; finish(false); });
    p.on('close', (code) => finish(code === 0)); p.on('exit', (code) => { left = true; setTimeout(() => finish(code === 0), 300); });
  });
}
/* The line most likely to say what went wrong. */
export const reason = (r) => (r.late ? 'It ran out of time' : (r.out.split('\n').find((l) => /\b\w*Error\b/.test(l) && !/^\s*at /.test(l)) ?? r.out.split('\n').at(-1) ?? '').trim().replace(/(file:\/\/)?\/\S*?\/copy\//g, '').slice(0, 240)) || 'It failed and said nothing';
/* How many tests a command says it ran, leaving out any it skipped. Only the summary lines we know are read, whole: anything else, such as a program's own log, says nothing.
   Undefined when it doesn't say, which is not the same as none. */
const LEAD = /^(?:\[[^\]]+\]:? +|[\w@./:-]*[./:@][\w@./:-]*(?: [\w:-]+)?: +|[\w-]+ +\| +)?[^\w\s[]*\s*/; // what a workspace runner puts in front, such as "web:test: ", and a tick
const num = (s) => Number((s ?? '0').replaceAll(',', '')), without = (all, rest) => [...rest.matchAll(/(\d+) (?:tests? )?(?:skipped|skips?|pendings?|excluded|omissions?|ignored)\b/gi)].reduce((n, m) => n - num(m[1]), num(all));
const SAYS = [
  [/^pass +(\d+)$/, (m) => num(m[1])], // node, tape
  [/^(?:ok \| |test result: ok\. )?(\d[\d,]*) (?:tests? )?(?:passed|passing|pass)(?=$|[,;]| \(| in | \|)/i, (m) => num(m[1])], // pytest, mocha, cargo, playwright, bun, deno, ava
  [/^(\d+) (?:skipped|pending)(?=$|[,;]| \(| in )/i, () => 0],
  [/^tests:? +(?:.*?, )?(\d+) passed\b/i, (m) => num(m[1])], [/^tests:? +(?!.*\bpassed\b)\d+ (?:skipped|todo|pending|total)\b/i, () => 0], // jest, vitest
  [/^tests: +(\d+), assertions: +\d+(.*)$/i, (m) => num(m[1]) - [...m[2].matchAll(/(?:skipped|incomplete): +(\d+)/gi)].reduce((n, x) => n + num(x[1]), 0)], // phpunit
  [/^tests: succeeded (\d+)/i, (m) => num(m[1])], // scalatest
  [/^OK \((\d+) tests?\b/, (m) => num(m[1])], // phpunit, junit 4
  [/^tests run: *(\d+)(?:.*?skipped: *(\d+))?/i, (m) => num(m[1]) - num(m[2])], // maven
  [/^(?:\d+ doctests?, )?(\d+) (?:tests?|specs?|examples?|runs), (.*\bfailures?\b.*)$/i, (m) => without(m[1], m[2])], // rspec, minitest, exunit, jasmine, bats
  [/^executed (\d+) tests?, with (.*)$/i, (m) => without(m[1], m[2])], // swift
  [/\bexecuted (\d+) of \d+\b/i, (m) => num(m[1])], // karma
  [/^ran (\d+) tests? (?:containing|in) /i, (m) => num(m[1])], // unittest, clojure
  [/^(?:.*[,│] *)?pass(?:ed|ing): +(\d+)(?= *(?:$|[,│]))/i, (m) => num(m[1])], // dotnet, cypress, uvu
  [/^files=\d+, tests=(\d+)/i, (m) => num(m[1])], [/^\d+% tests passed, \d+ tests failed out of (\d+)/, (m) => num(m[1])], [/^[\d:]+ \+(\d+)(?: ~\d+)?: all tests passed/i, (m) => num(m[1])], // prove (Perl), ctest, flutter
  [/^ok\s+\S+\s+(?:[\d.]+s|\(cached\))(?!.*no tests to run)/, () => 1], [/^-* *PASS: /, () => 1], // go
  [/\bno tests? (?:files?|suites?|cases?|to run)\b|\bno tests? (?:were |was )?(?:found|ran|run|executed)\b/i, () => 0],
];
export function count(r) {
  const lines = (r.all ?? r.out).replace(/\x1b\[[\d;]*m/g, '').split(/\r?\n/).map((l) => l.trim()), said = [], tap = []; let ran, total = false, files = 0;
  for (const whole of lines) {
    if (/\b(?:test (?:suites|files)|spec files):? /i.test(whole)) continue;
    if (/^(?:ok \d+ - |✔ )(?:\S*\/)?\S+\.[cm]?[jt]sx?(?: \([\d.]+ms\))?$/.test(whole)) files++; // node calls a file with no tests in it one pass
    if (/^ok \d+\b/.test(whole)) tap.push(/# *(?:skip|todo)/i.test(whole) ? 0 : 1);
    const l = whole.replace(LEAD, ''), skipped = l.match(/^OK \(.*?skipped=(\d+)/); if (skipped && ran !== undefined) { said[ran] -= num(skipped[1]); ran = undefined; continue; }
    for (const [p, n] of SAYS) { const m = l.match(p) ?? whole.match(p); if (m) { if (/^ran /i.test(l)) ran = said.length; if (/^pass /.test(l)) total = true; said.push(n(m)); break; } }
  }
  if (!total) said.push(...tap);
  if (!said.length) return undefined; const most = Math.max(...said); return total && files && most <= files ? undefined : Math.max(0, most);
}
/* Names in this version that are one file on this computer, because they differ only in capitals. */
export function twins(copy) {
  if (!existsSync(join(copy, '.GIT'))) return new Set(); const by = new Map(); for (const f of git(copy, 'ls-files', '-z').split('\0').filter(Boolean)) { const k = f.normalize('NFC').toLowerCase(); by.set(k, [...(by.get(k) ?? []), f]); }
  return new Set([...by.values()].filter((v) => v.length > 1).flat());
}
/* Files that are tests, going by their names. */
export const TESTS = /(^|\/)test[-_][^/]*$|(^|\/)(tests?|__tests__|spec)\/|(^|[./_-])(test|spec)\.\w+$/;
