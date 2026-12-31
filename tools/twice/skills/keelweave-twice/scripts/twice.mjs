#!/usr/bin/env node
/* If this command runs twice, or stops halfway and runs again, is anything wrong? Tries it in throwaway copies, and compares what is left behind. */
import { isUtf8 } from 'node:buffer';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { box, git, judge, reason, shell, tool, uncommitted, whole } from './shared.mjs';

const HELP = `twice: if this runs twice, or stops halfway, is anything wrong?

Runs a command in a throwaway copy, then again, and looks at what changed.
Then stops it partway, runs it again, and compares that with a clean run.
It also tries to stop it at the moment a file is open and not yet filled.

  twice [commit] --do "<command>" [--look "<command>"] [--test "<command>"] [--cuts 4] [--setup "<command>"] [--timeout 120] [--json]

  commit      the version to try it on. HEAD if not said
  --do        the command to try. Without it, the answer can't be a pass
  --look      prints what matters after a run, such as rows in a database. Without it, the copy's files, branches and tags are compared
  --test      run after one go, after two, and after each stop. It has to pass every time
  --cuts      how many places to stop it, spread over its changes to files, with the last one before it ends always among them. Also how many files to catch part written. 0 asks only about running twice
  --setup     run first in each copy, such as "npm ci"
  --timeout   seconds allowed for each command
  --json      one JSON answer on stdout, for an agent

Example: twice HEAD --do "node import.mjs" --test "npm test"

It runs your command for real, several times, with your permissions, and with CI=1 set. The copy doesn't stop it reaching a real service.`;

const never = ['Anything outside the copy: services, databases, messages and files elsewhere. Print them with --look if you can.', 'Whether the first run was right. It only compares one run with another.', 'Two at the same time.', 'A second run on another minute, hour or day. The two here were about a second apart.', 'When files were last changed.', 'Being stopped with Ctrl-C, when a command may tidy up after itself. Every stop here was sudden.', 'Anything the command starts and lets go of completely, so that it carries on alone.', 'The rest of .git, beyond its commits, branches and tags. In node_modules, only names and sizes, and nothing that starts with a dot.'];
/* k of the numbers from 1 to n, evenly spread, and always the last. */
const spread = (n, k) => (k >= n ? Array.from({ length: n }, (_, i) => i + 1) : k === 1 ? [n] : [...new Set(Array.from({ length: k }, (_, i) => 1 + Math.round((i * (n - 1)) / (k - 1))))]);
const TRIES = 20, sha = (...x) => { const h = createHash('sha256'); for (const y of x) h.update(y); return h.digest('hex'); };

/* Everything in the copy, by its bytes and permissions. The copy's own path is swapped for a marker, because each copy has a different one. */
function files(root) {
  const all = new Map(), own = Buffer.from(root).toString('latin1');
  const sizes = (d) => readdirSync(d, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')).sort((a, b) => (a.name < b.name ? -1 : 1)).map((e) => { const p = join(d, e.name); return `${e.name} ${e.isDirectory() ? `(${sizes(p)})` : lstatSync(p).size}`; }).join('\n');
  const go = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name), name = relative(root, p); if (p === join(root, '.git')) continue; const mode = String(lstatSync(p).mode & 0o777);
    if (e.isDirectory()) { all.set(`${name}/`, { hash: `folder ${mode}` }); if (e.name === 'node_modules') { const s = sizes(p); all.set(`${name}/ (what is in it)`, { hash: sha(s), lines: s.split('\n').length }); } else go(p); }
    else if (e.isSymbolicLink()) all.set(name, { hash: `link ${readlinkSync(p).replaceAll(root, '(the copy)')}` });
    else if (e.isFile()) { const raw = readFileSync(p), text = raw.toString('latin1').replaceAll(own, '(the copy)'); all.set(name, { hash: sha(text, mode), bytes: sha(text), mode, size: raw.length, at: lstatSync(p).mtimeMs, database: text.startsWith('SQLite format 3\0'), lines: raw.includes(0) || !isUtf8(raw) ? undefined : text.split('\n').length }); } else all.set(name, { hash: 'something that is not a file' }); } };
  go(root); let refs = '', commits = 0; try { refs = git(root, 'for-each-ref', '--format=%(refname) %(objectname)') + git(root, 'rev-parse', 'HEAD'); commits = Number(git(root, 'rev-list', '--all', 'HEAD', '--count')); } catch { refs = 'unreadable'; }
  return all.set('.git (commits, branches and tags)', { hash: sha(refs), lines: refs.split('\n').length + commits });
}
/* A quick look, to see whether anything has moved. It reads no contents. */
function glance(root) { let s = ''; const go = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { if (['.git', 'node_modules'].includes(e.name)) continue; const p = join(d, e.name); try { const i = lstatSync(p); s += e.isDirectory() ? `${p}\n` : `${p} ${i.size} ${i.mtimeMs}\n`; if (e.isDirectory()) go(p); } catch {} } }; go(root); return s; }
/* Some names are new on every run, such as a random id. In a folder where two clean runs left different names, those are taken together: how many, and what is in them. */
function together(once, other, before) {
  const known = (n) => before.has(n) || (once.has(n) && other.has(n)), up = (n) => n.slice(0, n.replace(/\/$/, '').lastIndexOf('/') + 1);
  const top = (name) => { for (let i = name.indexOf('/'); i > 0; i = name.indexOf('/', i + 1)) if (!known(name.slice(0, i + 1))) return name.slice(0, i + 1); return known(name) ? undefined : name; };
  const where = new Set([...once.keys(), ...other.keys()].filter((n) => once.has(n) !== other.has(n)).map(top).filter(Boolean).map(up));
  return (map) => { const out = new Map(), sets = new Map(); for (const [name, v] of map) { const t = top(name); if (t === undefined || !where.has(up(t))) { out.set(name, v); continue; } const k = `${up(t)}(new names every time)`, c = sets.get(k) ?? { tops: new Set(), all: [], lines: 0 }; c.tops.add(t); c.all.push(v.hash); c.lines += v.lines ?? 0; sets.set(k, c); }
    for (const [k, c] of sets) out.set(k, { hash: sha(c.all.sort().join('\n')), count: c.tops.size, lines: c.lines }); return out; };
}
/* What is different between two looks: a list of names, each with what happened to it. */
function changes(from, to) {
  return [...new Set([...from.keys(), ...to.keys()])].sort().flatMap((name) => { const a = from.get(name), b = to.get(name); if (a?.hash === b?.hash) return []; const more = a?.lines && b?.lines ? b.lines - a.lines : 0, extra = (b?.count ?? 0) - (a?.count ?? 0), hash = b?.hash;
    if (extra) return [{ name, extra, more, hash, spare: extra > 0, how: `there ${b?.count === 1 ? 'is' : 'are'} ${b?.count ?? 0}, and a clean run leaves ${a?.count ?? 0}` }];
    return [{ name, more, hash, gone: !b, spare: !a, moded: !!a?.bytes && a.bytes === b?.bytes, how: !a ? 'it is there, and was not after a clean run' : !b ? 'it is gone' : more ? `it has ${Math.abs(more)} ${more > 0 ? 'more' : 'fewer'} ${Math.abs(more) === 1 ? 'line' : 'lines'}` : a?.bytes === b?.bytes && a?.mode !== b?.mode ? `its permissions are ${Number(b.mode).toString(8)}, and a clean run leaves ${Number(a.mode).toString(8)}` : 'it is different' }]; });
}

await tool('twice', HELP, { do: { type: 'string' }, look: { type: 'string' }, cuts: { type: 'string', default: '4' } }, async (name, o, say) => {
  const here = process.cwd(), commit = judge(here, name), cuts = whole('--cuts', o.cuts, 0, 20), stops = [], findings = [], notes = uncommitted(here), vague = new Map(); let minor = 0, compared = false; let busy = false; for (const k of ['do', 'look']) o[k] = o[k]?.trim();
  const unsure = (summary, next, more = []) => say(3, { summary, next, findings: [...findings, ...more], notChecked: [...notes, ...never], stops });
  if (!o.do) return unsure('No command was given, so nothing was run twice.', 'Run it again with --do "<the command to try>".');
  class Stop extends Error { constructor(...a) { super(a[0]); this.say = a; } }
  const run = async (at, command, what) => { const r = await shell(at, command, o.timeout); if (command === o.do && r.busy) busy = true; if (!r.ok) throw new Stop(`${what} ${r.late ? 'ran out of time' : 'failed'}, so nothing was learnt.`, r.late ? 'Give it longer with --timeout.' : 'Get it working once, then run this again.', [{ what: reason(r) }]); return r; };
  const look = async (copy, at) => {
    if (!o.look) { try { return files(copy); } catch (e) { throw new Stop(`Something in the copy can't be read, so it can't be compared: ${String(e.message).replaceAll(copy, '').slice(0, 160)}`, 'Use --look to print the part that matters.'); } }
    const r = await run(at, o.look, 'The --look command'); if (r.long) throw new Stop('--look printed more than 20,000 characters, which is too much to compare.', 'Make it print less, such as a count or a checksum.');
    const out = r.out.replaceAll(copy, '(the copy)'); return new Map([['what --look prints', { hash: out, lines: out ? out.split('\n').length : 0 }]]);
  };
  // With nothing there yet, or only half of it, --look may fail. That is a state like any other.
  const FAILED = 'it failed', glimpse = async (copy, at) => { try { return await look(copy, at); } catch (e) { if (!o.look || !(e instanceof Stop)) throw e; return new Map([['what --look prints', { hash: FAILED, lines: 0 }]]); } }, broke = (map) => map.get('what --look prints')?.hash === FAILED;
  const fresh = (use) => box(here, commit, async (copy, at) => { if (!existsSync(at)) throw new Stop('The folder you ran this from is not in that version.', 'Run it from a folder that was there then.'); if (o.setup) await run(at, o.setup, 'The setup command'); return use(copy, at); });
  const pause = () => new Promise((r) => setTimeout(r, 1100)); // So that a clock which counts in seconds has moved on.
  // One line for a few, and one line for a crowd of them.
  const tell = (when, list, stopped) => { if (stopped && list.length && list.every((c) => c.spare || c.moded)) minor += list.length <= 3 ? list.length : 1; if (list.length <= 3) for (const c of list) findings.push({ where: c.name, what: `${when}, ${c.how}` }); else findings.push({ where: list[0].name, what: `${when}, ${list.length} things differ. The first: ${list[0].how}. Others: ${list.slice(1, 5).map((c) => c.name).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''}` }); };
  const bad = (r) => (r.late ? 'ran out of time' : `failed: ${reason(r)}`);

  const wrong = () => {
    const kinds = new Set(findings.map((f) => (/^Stopped/.test(f.what) ? 'stopping halfway' : 'running it twice'))), slight = minor && minor === findings.length;
    return say(1, { summary: slight ? 'Stopping halfway leaves something behind, or changes a permission. Everything else ends as it does after one run.' : `${[...kinds].join(' and ').replace(/^./, (c) => c.toUpperCase())} leaves something different from running it once.`, next: slight ? 'See whether it matters. If it does, clear up what an earlier run left before starting.' : 'Make it safe to repeat: check for what is there already, or write to one side and swap it in at the end.', findings, notChecked: [...notes, ...never], stops });
  };
  try {
    let before, once, again, took, touched, refused;
    await fresh(async (copy, at) => {
      before = await glimpse(copy, at); const was = glance(copy), began = Date.now(); await run(at, o.do, 'The command'); took = Date.now() - began; touched = !o.look && glance(copy) !== was; once = await look(copy, at);
      // A project may keep what the command makes. Then writing the same thing again is already a second run.
      if (!changes(before, once).length && !touched) throw new Stop(`One run changed nothing that ${o.look ? '--look prints' : 'shows in the files'}, so a second would prove nothing.`, o.look ? 'Make --look print something the command changes.' : 'If it changes something elsewhere, print that with --look.');
      await pause(); const r = await shell(at, o.do, o.timeout); if (r.ok) { again = await glimpse(copy, at); if (broke(again)) { again = undefined; findings.push({ what: 'After a second run, --look fails' }); } } else { refused = bad(r); findings.push({ what: `The second run ${refused}` }); }
    });
    // The tests get copies of their own, so that what they write is never mistaken for the command's work.
    if (o.test) await fresh(async (copy, at) => { await run(at, o.do, 'The command'); await run(at, o.test, 'The test command, after one run,'); });
    if (o.test && again) await fresh(async (copy, at) => { await run(at, o.do, 'The command'); await pause(); await run(at, o.do, 'The second run, in another copy,'); const t = await shell(at, o.test, o.timeout); if (!t.ok) findings.push({ what: `The tests pass after one run, and after two they ${t.late ? 'run out of time' : `fail: ${reason(t)}`}` }); });

    // A second clean run, somewhere else. What differs here differs every time, such as a date. It can't be held against running twice, and it can't be part of a pass.
    const start = Date.now(), other = await fresh(async (copy, at) => { await run(at, o.do, 'The command, in a second clean copy,'); return look(copy, at); }), each = Date.now() - start, plain = once, group = together(once, other, before); once = group(once);
    const restless = new Map(changes(once, group(other)).map((c) => [c.name, c])), odd = (c) => restless.get(c.name);
    // A database can hold the same rows in different bytes. So that is neither right nor wrong until --look says what is in it.
    const isData = (n, now) => { const m = n.replace(/-(wal|shm|journal)$/, ''); return [once, now].some((x) => x.get(m)?.database); };
    compared = true;
    const judge = (now) => changes(once, group(now)).filter((c) => { if (c.gone || !isData(c.name, now)) return true; vague.set(c.name, { where: c.name, what: 'a database, and its bytes are not the same as after one run. That may not matter' }); return false; }).filter((c) => !odd(c) || c.gone || (c.extra && !odd(c).extra) || (c.more && !odd(c).more));
    const hazy = [...once.keys()].filter((k) => k.endsWith('(new names every time)') && !restless.has(k)); if (hazy.length) notes.push(`The names in ${hazy.join(', ')}. They are new on every run, so only how many there are, and what is in them, was compared.`);
    if (restless.size) notes.push(`Whether ${[...restless.keys()].slice(0, 6).join(', ')}${restless.size > 6 ? ` and ${restless.size - 6} more` : ''} ended up right. Different every time, even on a clean run, so only the number of lines and files was looked at, and only where that stays the same.`);
    const key = (c) => `${c.name} ${c.how} ${odd(c) ? '' : c.hash}`, told = new Set(); if (again) { const list = judge(again); list.forEach((c) => told.add(key(c))); tell('After a second run', list); }

    // After a stop: run it again, and it should end up as if nothing had happened. What the second run already showed is not news.
    const retry = async (copy, at, when, where, half) => {
      const r = await shell(at, o.do, o.timeout); if (!r.ok) { if (half || bad(r) !== refused) findings.push({ where, what: `${when}, then run again, it ${bad(r)}` }); return; }
      const now = await glimpse(copy, at); if (broke(now)) { findings.push({ where, what: `${when}, then run again, --look fails` }); return; } tell(`${when}, then run again`, judge(now).filter((c) => !told.has(key(c))), true);
      if (o.test) { const t = await shell(at, o.test, o.timeout); if (!t.ok) findings.push({ where, what: `${when}, then run again, the tests ${t.late ? 'run out of time' : `fail: ${reason(t)}`}` }); }
    };
    // How many changes there are to stop between, as seen from outside. Quick ones blur into one, so this is never exact.
    let total = 0; if (cuts && !o.look) await fresh(async (copy, at) => { let last = glance(copy); const r = await shell(at, o.do, o.timeout * 5, () => { const now = glance(copy); if (now !== last) { last = now; total++; } return false; }); if (!r.ok) throw new Stop(`The command, in another clean copy, ${r.late ? 'ran out of time' : 'failed'}, so nothing was learnt about stopping.`, 'Get it working every time, then run this again.', [{ what: reason(r) }]); if (glance(copy) !== last) total++; });
    const few = o.look || total - 1 <= cuts, places = few ? Array.from({ length: cuts }, (_, n) => n + 1) : spread(total - 1, cuts); let spare = 3;
    while (places.length) {
      const i = places.shift();
      const wait = Math.max(5, Math.round((took * i) / (cuts + 1))); let over = false;
      await fresh(async (copy, at) => {
        // --look may be about something that isn't a file, so then it can only go by the clock.
        let last = glance(copy), seen = 0, hit = false; const cut = o.look ? await shell(at, o.do, wait / 1000) : await shell(at, o.do, o.timeout * 5, () => { const now = glance(copy); if (now !== last) { last = now; hit = ++seen === i; } return hit; });
        const after = o.look ? `${wait} ms` : `change ${i}`; if (!cut.late || (!o.look && !hit)) { over = !o.look; if (o.look) stops.push({ after, landed: false, half: false }); return; }
        const then = group(await glimpse(copy, at)), half = changes(before, then).length > 0 && changes(once, then).some((c) => !odd(c) || c.more || c.gone); stops.push({ after, landed: true, half });
        await retry(copy, at, `Stopped after ${o.look ? after : i === 1 ? 'its first change' : `${i} changes`}`, undefined, half);
      });
      // It finished before making that many changes. The last gap matters most, so that one is tried again a little earlier.
      if (over && few) break; if (over && !places.length && spare-- && i > 1) places.push(i - 1);
    }
    // The moment between opening a file and filling it lasts microseconds. So one file at a time is watched without pause, and the command stopped as that file changes.
    const wrote = o.look ? [] : [...plain].filter(([n, v]) => v.size && v.hash !== before.get(n)?.hash), could = wrote.filter(([n]) => before.has(n) || other.has(n)).sort(([, a], [, b]) => a.at - b.at), tries = Math.min(TRIES, Math.max(3, Math.floor(20_000 / Math.max(each, 1)))), missed = [];
    for (const [file, { size }] of cuts ? spread(could.length, cuts).map((n) => could[n - 1]) : []) {
      // One moment may be harmless and the next one not, so it goes on until something is wrong or the tries run out.
      const caught = new Set(); let part = false; const had = findings.length; for (let n = 0; n < tries && findings.length === had; n++) await fresh(async (copy, at) => {
        const p = join(copy, file), see = () => { const i = statSync(p, { throwIfNoEntry: false }); return i ? `${i.size} ${i.mtimeMs}` : ''; }, was = see(); let hit = false; await shell(at, o.do, o.timeout, undefined, () => (hit = see() !== was)); if (!hit) return;
        const i = statSync(p, { throwIfNoEntry: false }), now = i?.size, state = `${now} ${i?.mode}`; if (now === undefined) return;
        if (now >= (odd({ name: file }) ? size / 2 : size)) { // This file is full. Something after it may still be missing.
          const left = changes(once, group(await look(copy, at))).filter((c) => !odd(c) || c.gone), key = left.map((c) => c.name + c.hash).join('\n'); if (!left.length || caught.has(key)) return;
          caught.add(key); stops.push({ after: `finishing ${file}`, landed: true, half: true }); await retry(copy, at, 'Stopped as soon as this file was written, with more still to do', file, true); return;
        }
        part = true; if (caught.has(state)) return;
        caught.add(state); stops.push({ after: `opening ${file}`, landed: true, half: true, left: now }); await retry(copy, at, `Stopped while writing this file, with ${now ? `${now} of its ${size} bytes` : 'nothing'} in it`, file, true);
      });
      if (!part) missed.push(file);
    }
    const untried = wrote.length - Math.min(could.length, cuts); if (cuts && missed.length) notes.push(`A stop while writing ${missed.join(', ')}. It was tried ${tries} times, and never caught part written.`);
    if (cuts && (untried || o.look)) notes.push(o.look ? 'A stop while a file is being written. With --look, none was tried.' : `A stop while writing ${untried} other ${untried === 1 ? 'file' : 'files'}. More --cuts tries more, but not files with a new name every time.`);

    const landed = stops.filter((s) => s.landed).length, half = stops.filter((s) => s.half).length; notes.unshift(cuts ? `Every place it could stop.${total ? ` It makes about ${total} ${total === 1 ? 'change' : 'changes'} to files that can be told apart.` : ''} It was stopped ${landed} ${landed === 1 ? 'time' : 'times'}, and ${half} of those caught it half done.` : 'Stopping halfway. You asked for no cuts.');
    if (findings.length) return wrong();
    if (busy) return unsure('It ended with something of its own still running, which was then stopped. So its work was never finished, and can\'t be compared.', 'Give it a command that waits until everything is done.');
    if (vague.size) return unsure('Nothing wrong was seen, but a database is not the same, byte for byte. It may hold the same rows, or not.', 'Use --look to print what is in it, such as --look \'sqlite3 app.db "select * from orders order by id"\'.', [...vague.values()]);
    if (restless.size || hazy.length) return unsure('Nothing wrong was seen, but some of what it changes is different every time, so that part can\'t be compared.', 'Use --look to print only what should stay the same.');
    if (cuts && !half) return unsure('Running it twice is fine. It was never caught half done, so nobody knows about stopping halfway.', 'Try more places with --cuts, or ask only about running twice with --cuts 0.');
    return say(0, { summary: cuts ? `Running it twice, and stopping it halfway ${half} ${half === 1 ? 'time' : 'times'}, ended the same as running it once.` : 'Running it twice ended the same as running it once.', next: 'Nothing to do. If it has to be retried, that looks fine.', findings, notChecked: [...notes, ...never], stops });
  } catch (e) { if (e instanceof Stop) { if (!compared || !findings.length) return unsure(...e.say); notes.unshift(`The rest. It ended early: ${e.say[0]}`); return wrong(); } throw e; }
});
