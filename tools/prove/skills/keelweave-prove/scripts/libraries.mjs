/* If a library this commit moved went wrong, would a test say so?
   Takes the library away, inside the throwaway copy, and runs the tests. If they still pass, nothing they do depends on it.
   It never says "passed": tests that need a library may still not notice it giving a wrong answer. */
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, join, relative, sep } from 'node:path';
import { git, parents, reason, shell, TESTS } from './shared.mjs';

const CODE = /\.(m|c)?(j|t)sx?$/, SETTINGS = /(^|\/)(\.[^/]+|[^/]+\.config)\.(m|c)?(j|t)s$/, LOCKS = ['package-lock.json', 'npm-shrinkwrap.json'], OTHER = /(^|\/)(pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/;
const KINDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const parse = (t) => { try { return JSON.parse(t); } catch { return undefined; } }, escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const show = (copy, at, f) => { try { return git(copy, 'show', `${at}:${f}`); } catch { return undefined; } };
/* What a lock file holds: what the folder's own code gets, and what only other libraries get. The same version can still be a different download. */
function locked(text, folder) {
  const own = {}, deep = {}, all = parse(text ?? ''), id = (v) => [v.version, v.resolved, v.integrity].join(' ');
  const put = (k, name, at, v) => { if (at === '' || at === folder) { if (!(name in own) || at === folder) own[name] = { version: v.version, id: id(v) }; } else deep[k] = id(v); };
  if (all?.packages) for (const [k, v] of Object.entries(all.packages)) { const i = k.lastIndexOf('node_modules/'); if (i >= 0 && !v.link) put(k, k.slice(i + 13), k.slice(0, i), v); }
  else if (all?.dependencies) { const down = (list, at) => { for (const [name, v] of Object.entries(list)) { put(`${at}node_modules/${name}`, name, at, v); if (v.dependencies) down(v.dependencies, `${at}node_modules/${name}/`); } }; down(all.dependencies, ''); } else return undefined;
  return { own, deep };
}
/* Is this version one that package.json allows? Undefined when the range is a kind this can't read. */
function allows(range, version) {
  const m = String(range).trim().match(/^([~^]|>=)?\s*v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?(-[\w.-]+)?$/), v = String(version).match(/^(\d+)\.(\d+)\.(\d+)(-.+)?/); if (!m || !v || m[5] || v[4]) return range === version ? true : undefined;
  const [, how = '', a, b, c] = m, want = [a, b, c].map((x) => (x === undefined || /[x*]/.test(x) ? undefined : Number(x))), got = v.slice(1, 4).map(Number), from = want.map((x) => x ?? 0), least = got.map((g, k) => g - from[k]).find((x) => x) ?? 0;
  if (how === '>=') return least >= 0; if (how === '^') { const lead = from[0] ? 0 : from[1] ? 1 : want[2] === undefined ? (want[1] === undefined ? 0 : 1) : 2; return least >= 0 && from.slice(0, lead + 1).every((x, k) => x === got[k]); }
  if (how === '~') return least >= 0 && from[0] === got[0] && (want[1] === undefined || from[1] === got[1]); return want.every((x, k) => x === undefined || x === got[k]);
}

/* Which libraries a commit moved, for the folder it was asked from. "unknown" is what may have moved unseen, so it can't end in a pass. */
export function moved(copy, commit, prefix) {
  const from = parents(copy, commit)[0], files = git(copy, 'diff-tree', '--root', '-r', '--no-commit-id', '--name-only', '--no-renames', '-z', commit).split('\0').filter((f) => f && !/(^|\/)node_modules\//.test(f)), out = { libraries: [], beneath: [], notes: [], unknown: [], gone: [], locked: {}, wants: {} };
  const read = (at, f) => { const p = (at && parse(show(copy, at, f) ?? '')) || {}; return Object.assign({}, ...KINDS.map((k) => p[k])); }, manifest = `${prefix}package.json`; out.wants = read(commit, manifest);
  const up = [prefix]; for (let p = prefix; p; ) { p = p.replace(/[^/]+\/$/, ''); up.push(p); }
  const lock = up.flatMap((p) => LOCKS.map((l) => p + l)).find((f) => show(copy, commit, f) !== undefined), part = prefix.slice((lock ?? '').lastIndexOf('/') + 1), now = lock && locked(show(copy, commit, lock), part), was = lock && from ? locked(show(copy, from, lock), part) : undefined; if (now) out.locked = now.own;
  const others = files.filter((f) => /(^|\/)package\.json$/.test(f) && f !== manifest && JSON.stringify(read(from, f)) !== JSON.stringify(read(commit, f))); if (others.length) out.unknown.push(`it also changed the libraries in ${others.join(', ')}. Run this from there to ask about those`);
  const unread = files.filter((f) => OTHER.test(f)); if (unread.length) out.unknown.push(`it changed ${unread.join(', ')}, which this can't read. Name each library that moved with --library`);
  if (files.includes(lock) && !now) out.unknown.push(`it changed ${lock}, which this can't read. Name each library that moved with --library`);
  const other = files.filter((f) => LOCKS.includes(basename(f)) && f !== lock); if (other.length) out.unknown.push(`it changed or took out ${other.join(', ')}, which isn't the lock file for this folder`);
  const forced = (at) => { const p = (at && parse(show(copy, at, manifest) ?? '')) || {}; return JSON.stringify([p.overrides, p.resolutions, p.pnpm?.overrides]); }; if (files.includes(manifest) && forced(from) !== forced(commit)) out.unknown.push('it changed which versions are forced on other libraries (overrides or resolutions)');
  const names = new Map();
  if (now && was && files.includes(lock)) {
    for (const [name, v] of Object.entries(now.own)) if (was.own[name]?.id !== v.id) names.set(name, v.version);
    out.beneath = Object.keys(now.deep).filter((k) => was.deep[k] !== now.deep[k]).map((k) => k.slice(k.lastIndexOf('node_modules/') + 13));
  } else if (now && files.includes(lock)) out.notes.push('What moved under the libraries named in package.json. There was no lock file before this to compare with.');
  if (files.includes(manifest)) { const a = read(from, manifest); out.gone = Object.keys(a).filter((name) => !(name in out.wants)); for (const [name, to] of Object.entries(out.wants)) if (a[name] !== to) names.set(name, to); }
  out.libraries = [...names.keys()].map((name) => ({ name })); return out;
}

/* Comments look like code to a search, so they go first. What is left keeps its place, line for line. A comment sign inside a string isn't one. */
const bare = (text) => text.replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1|\/\*[\s\S]*?\*\/|(^|[\s;{}(),])\/\/[^\n]*/g, (m, quote, lead = '') => (quote ? m : lead + m.slice(lead.length).replace(/[^\n]/g, ' ')));
/* Where the project's own code brings a library in. Tests, settings and types are set apart: they aren't the program. */
function uses(copy, work, names) {
  const out = new Map(names.map((n) => [n, { dirs: new Set(), first: undefined, beside: false, unread: [], loose: undefined, typed: true }]));
  for (const f of git(work, 'ls-files', '-z').split('\0').filter((x) => /\.((m|c)?(j|t)sx?|vue|svelte|astro|mdx)$/.test(x) && !/(^|\/)node_modules\//.test(x) && !/\.d\.(m|c)?ts$/.test(x))) {
    const path = join(work, f); if (!existsSync(path) || !lstatSync(path).isFile()) continue; const text = bare(readFileSync(path, 'utf8')), beside = TESTS.test(relative(copy, path)) || SETTINGS.test(f);
    for (const [name, u] of out) {
      if (!text.includes(name)) continue;
      for (const m of text.matchAll(new RegExp(`(['"\`])${escape(name)}(?:/[^'"\`]*)?\\1`, 'g'))) {
        const start = text.slice(0, m.index).trimEnd(), here = `${relative(copy, path)}:${text.slice(0, m.index).split('\n').length}`; if (!/(\bfrom|\bimport|\b(require|import)\s*\()$/.test(start.slice(-40))) { if (!beside) u.loose ??= here; continue; }
        if (/tsx?$/.test(f) && /\bimport\s*\($/.test(start) && (/\btypeof\s+import\s*\($/.test(start) || /^\s*\)\s*\.\s*(?!then\b|catch\b|finally\b)\w/.test(text.slice(m.index + m[0].length)))) continue; // Only its types.
        const said = start.match(/\b(?:import|export)\s+(type\s+)?([\w$*{}\s,"']*?)\s*from\s*$/); if (said?.[1] || /^\{\s*(type\s+[\w$]+(\s+as\s+[\w$]+)?\s*,?\s*)+\}$/.test(said?.[2] ?? '')) continue;
        if (beside) { u.beside = true; continue; } if (!CODE.test(f)) { u.unread.push(f); continue; }
        u.first ??= here; u.dirs.add(dirname(path)); if (!said || !/tsx?$/.test(f)) u.typed = false;
      }
    }
  }
  return out;
}

/* The whole question, for one commit. Gives back an answer in the same shape as any other, or undefined if no library moved and none was named. */
export async function libraries({ copy, work, commit, only, test, setup, seconds, tries }) {
  const prefix = relative(copy, work) ? `${relative(copy, work).split(sep).join('/')}/` : '', id = commit.slice(0, 7), all = moved(copy, commit, prefix), away = only ? [] : all.gone, notes = only ? [] : [...all.notes], unknown = only ? [] : all.unknown;
  if (only) Object.assign(all, { libraries: [{ name: only }], beneath: [] });
  if (!all.libraries.length && !all.beneath.length && !notes.length && !unknown.length && !away.length) return undefined;
  const never = ["Whether the new version is right or safe. It takes the library away; it doesn't compare versions.", 'Whether your tests would notice a library giving a wrong answer. It only finds the ones they never depend on.', 'Files built before the tests ran, with a library packed inside. If your tests use those, put the build in --test.', 'Tests that remember an earlier result and skip themselves. Turn that off in --test.', 'A setting or an alias that points a library\'s name somewhere else.'], planted = [], findings = [], doubts = unknown.map((what) => ({ what: `${id}: ${what}` }));
  const end = (exit, summary, next) => ({ exit, summary, next, findings: exit === 1 ? findings : doubts, notChecked: [...new Set([...(exit === 1 ? doubts.map((d) => `${d.what}${d.where ? ` (${d.where})` : ''}`) : []), ...notes, ...never])], tried: planted.length, planted }), unsure = (s, n, f) => { doubts.push(...(f ?? [])); return end(3, s, n); };
  if (!existsSync(work)) return unsure('The folder you ran this from is not in that commit.', 'Run it from a folder that was there then.');
  const use = uses(copy, work, [...all.libraries.map((l) => l.name), ...away]), mine = all.libraries.filter((l) => use.get(l.name).dirs.size), rest = all.libraries.filter((l) => !mine.includes(l)), few = (a) => [...new Set(a)].slice(0, 6).join(', ') + (new Set(a).size > 6 ? ` and ${new Set(a).size - 6} more` : '');
  for (const [name, u] of use) if (u.unread.length) doubts.push({ where: u.unread[0], what: `${name}: used in ${few(u.unread)}, a kind of file this can't read` });
  for (const name of away) { const u = use.get(name); if (u.first) doubts.push({ where: u.first, what: `${name}: this commit takes it out of package.json, and code here still brings it in` }); else notes.push(`Whether anything still needs ${name}, which this commit takes out of package.json.`); }
  for (const l of rest) { const u = use.get(l.name); if (u.loose) doubts.push({ where: u.loose, what: `${l.name}: named here, in a way this can't follow` }); }
  const beside = rest.filter((l) => use.get(l.name).beside), quiet = rest.filter((l) => !beside.includes(l)); if (beside.length) notes.push(`Libraries that only tests or settings files bring in: ${few(beside.map((l) => l.name))}`); if (quiet.length || all.beneath.length) notes.push(`Libraries that moved, and that no code here brings in by name: ${few([...quiet.map((l) => l.name), ...all.beneath])}. Other libraries or commands may use them.`);
  if (!mine.length) return unsure(only ? `No code here brings in ${only} by name.` : `${id} may have moved libraries, but none that this project's own code was seen to bring in by name.`, 'Nothing was proved. Check these another way.');
  if (!test) return unsure(`${few(mine.map((l) => l.name))} moved, but there are no tests to notice if ${mine.length === 1 ? 'it' : 'one'} went wrong.`, 'Run it again with --test "<your test command>".');
  if (setup) { const s = await shell(work, setup, seconds); if (!s.ok) return unsure('The setup command failed, so nothing was tried.', 'Fix --setup and run it again.', [{ what: reason(s) }]); }
  const go = () => shell(work, test, seconds), before = await go(); if (!before.ok) return unsure(before.late ? 'The tests ran out of time with nothing taken away, so nothing was learnt.' : 'The tests already fail, so taking a library away would prove nothing.', before.late ? 'Give it longer with --timeout, or name a quicker set of tests.' : 'Get the tests passing, or correct --test, and run it again. If libraries aren\'t installed in the copy, add --setup "npm ci".', [{ what: reason(before) }]);

  // Find every place Node would look for each one. Only names inside the copy are ever moved, never the files behind them.
  const above = (d) => (dirname(d) === d ? [d] : [d, ...above(dirname(d))]), set = [];
  for (const l of mine) {
    const u = use.get(l.name), doubt = (what) => doubts.push({ where: u.first, what: `${l.name}: ${what}` }), places = [...new Set([...u.dirs].flatMap(above))].map((d) => join(d, 'node_modules', l.name)), inside = places.filter((h) => h.startsWith(copy + sep) && existsSync(h)), homes = [...new Set(inside.map((h) => join(realpathSync(dirname(h)), basename(h))))];
    if (isBuiltin(l.name)) { doubt('Node has its own part with that name, and uses that one'); continue; }
    if ([...u.dirs].some((d) => { const p = above(d).find((a) => a.startsWith(copy) && existsSync(join(a, 'package.json'))); return p && parse(readFileSync(join(p, 'package.json'), 'utf8'))?.name === l.name; })) { doubt('this project has the same name, so it may be bringing in itself'); continue; }
    if (/\bNODE_PATH\b/.test(`${test} ${setup ?? ''}`)) { doubt('NODE_PATH is set in the command, so it may be found somewhere else'); continue; }
    if (!homes.length) { doubt("it isn't installed in the copy"); continue; }
    if (homes.some((h) => !h.startsWith(copy + sep))) { doubt('it is installed outside the copy, so it was left alone'); continue; }
    if ([...places.filter((h) => !h.startsWith(copy + sep)), ...[...(process.env.NODE_PATH ?? '').split(delimiter).filter(Boolean), join(homedir(), '.node_modules'), join(homedir(), '.node_libraries')].map((d) => join(d, l.name))].some((h) => existsSync(h))) { doubt('there is another one outside the copy, which would take its place'); continue; }
    const versions = [...new Set(homes.map((h) => existsSync(join(h, 'package.json')) && parse(readFileSync(join(h, 'package.json'), 'utf8'))?.version).filter(Boolean))], plain = (v) => v?.replace(/^npm:.*@/, ''), due = plain(all.locked[l.name]?.version), want = plain(all.wants[l.name]);
    if (versions.length === 1 && (due ? due !== versions[0] : want && allows(want, versions[0]) === false)) { doubt(`version ${versions[0]} is installed, and this commit asks for ${due ?? want}`); continue; }
    set.push({ name: l.name, version: versions.join(' and '), v: [l.name, versions.join(' and ')].filter(Boolean).join(' '), first: u.first, typed: u.typed, homes, doubt });
  }

  /* The tests are ordinary code, and may move things about. So where a folder leads is looked at again before anything is taken away or put back: it may lead out of the copy by then. */
  let spoilt = false; const still = (h) => { try { return realpathSync(dirname(h)) === dirname(h); } catch { return false; } };
  const without = async (list) => {
    const homes = [...new Set(list.flatMap((x) => x.homes))], away = []; let r;
    try { for (const h of homes) { if (!still(h)) { spoilt = true; throw new Error('moved'); } renameSync(h, `${h}.keelweave-away`); away.push(h); } r = await go(); } catch { r = { ok: false, stuck: true }; }
    const back = !r.stuck && homes.some((h) => existsSync(h));
    for (const h of away.reverse()) { if (!still(h) || !existsSync(`${h}.keelweave-away`)) { spoilt = true; continue; } rmSync(h, { recursive: true, force: true }); renameSync(`${h}.keelweave-away`, h); }
    return { ...r, back: back || spoilt };
  };
  // All at once first. One that the tests can't do without would hide the rest, so a group that fails is split in two.
  const spare = [], needed = []; let left = tries * 2, groups = 0;
  const sift = async (group) => {
    if (!group.length) return; if (spoilt) { for (const x of group) x.doubt('the tests moved the libraries about, so it could not be tried'); return; } if (left-- <= 0) { for (const x of group) x.doubt('there were no tries left for it. Raise --tries'); return; }
    const r = await without(group); if (r.stuck) { for (const x of group) x.doubt("it couldn't be moved, so it was never away"); return; } if (r.back) { for (const x of group) x.doubt('the tests put it back by themselves, so it was never away'); return; }
    if (r.ok) { groups++; spare.push(...group); } else if (group.length > 1) { const half = Math.ceil(group.length / 2); await sift(group.slice(0, half)); await sift(group.slice(half)); } else if (r.late) group[0].doubt('the tests ran out of time with it taken away'); else needed.push(...group);
  };
  await sift(set); const apart = !spoilt && groups > 1 && !(await without(spare)).ok && (await go()).ok && !(await without(spare)).ok; // Two may each be spare only while the other is there.
  for (const x of [...spare, ...needed]) planted.push({ where: x.first, was: x.name, became: `${x.name} is taken away completely`, noticed: needed.includes(x), library: x.name, version: x.version });
  for (const x of needed) x.doubt("the tests need it. Whether they'd notice it giving a wrong answer, this can't tell");
  const typed = spare.filter((x) => x.typed).map((x) => x.name); if (typed.length) notes.push(`Whether these are used for more than their types: ${few(typed)}. If one isn't, taking it away can't matter.`);
  if (spare.length) findings.push({ where: spare[0].first, what: spare.length === 1 ? `${spare[0].v} was taken away completely, and the tests still passed` : `${spare.length} libraries were taken away completely${apart ? ', some at a time' : ', all at once'}, and the tests still passed: ${spare.map((x) => `${x.v} (${x.first})`).join(', ')}` });
  if (set.length && !spoilt && !(await go()).ok) return unsure('The tests pass, then fail in the same copy with nothing taken away, so nothing they said would count.', 'Make --test clean up after itself, then run it again.');
  if (findings.length) return end(1, `${few(spare.map((x) => x.name))} could go wrong without a test noticing. The tests pass without ${spare.length === 1 ? 'it' : 'them'}.`, 'For each one, add a test that uses it, or say why it cannot matter.');
  return unsure(needed.length ? `The tests need ${few(needed.map((x) => x.name))}. Whether they'd notice a wrong answer, this can't tell.` : 'No library could be taken away, so nothing was learnt.', 'Look at what the tests check about each one, or check it another way.');
}
