#!/usr/bin/env node
/* If this change were wrong, would a test say so? Plants small faults in it, one at a time, in a throwaway copy. */
import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { extname, join, sep } from 'node:path';
import { box, cutOff, edit, facts, git, judge, Moved, parents, reason, shell, TESTS, tool, twins, uncommitted, whole } from './shared.mjs';
import { parser, read } from './syntax.mjs';
import { libraries } from './libraries.mjs';
import { doubt, installed, isSettings, listed, plant } from './stryker.mjs';

const HELP = `prove: if this change were wrong, would a test say so?

Plants small faults in the lines a commit added, one at a time, in a throwaway copy, and sees whether your tests notice.
If the project uses Stryker, Stryker plants them: it knows many more. If not, this plants a few simple ones itself.
If the commit moves a library, it takes that library away too, to see if any test depends on it.

  prove [commit] --test "<command>" [--tries 8] [--faults auto] [--library <name>] [--setup "<command>"] [--timeout 120] [--json]

  commit      the commit to try. HEAD if not said
  --test      how your project runs its tests. Needed for an answer
  --tries     the most faults to plant, when Stryker isn't used. For libraries, twice this many test runs
  --faults    auto, own or stryker. Auto uses Stryker if package.json lists it
  --library   ask only about this library, whether or not the commit moved it
  --setup     run first in the copy, such as "npm ci". What it leaves running is stopped
  --timeout   seconds allowed for each command. Stryker gets ten times as long
  --json      one JSON answer on stdout, for an agent

Example: prove HEAD --test "npm test" --tries 12

It runs your project's own commands, with your permissions.`;

const SWAPS = [[/===/, '!=='], [/!==/, '==='], [/(?<!>)>=/, '<'], [/(?<!<)<=/, '>'], [/ > /, ' <= '], [/ < /, ' >= '], [/&&/, '||'], [/\|\|/, '&&'], [/\btrue\b/, 'false'], [/\bfalse\b/, 'true'], [/ \+ /, ' - '], [/ - /, ' + '], [/(?<![\w.$#])\d+(?![\w.])/, (n) => String(Number(n) + 1)]];
const KINDS = 'It plants comparisons, and/or, true/false, plus/minus and whole numbers';
const CODE = /\.(m|c)?(j|t)sx?$/;

/* A link could lead out of the copy, and a fault must never be written there. */
const inside = (copy, f) => lstatSync(join(copy, f)).isFile() && realpathSync(join(copy, f)).startsWith(copy + sep);
/* A fault that only breaks the grammar would be noticed by any test at all. Node can check JavaScript, not TypeScript. */
const parses = (text, kind) => spawnSync(process.execPath, ['--check', `--input-type=${kind}`, '-'], { input: text }).status === 0;
const kindOf = (file, text) => (/^\.(m|c)?js$/.test(extname(file)) ? ['module', 'commonjs'].find((k) => parses(text, k)) : undefined);
/* A path to another file isn't logic. A wrong one fails before any test can look. */
const PATHS = /\bfrom\s*['"]|\bimport\s*[('"]|\brequire\s*\(/;

/* The lines a commit added, by file. */
function added(copy, commit) {
  const from = parents(copy, commit)[0] ?? git(copy, 'hash-object', '-t', 'tree', '/dev/null').trim(), out = [];
  for (const file of git(copy, 'diff', '--name-only', '--no-renames', '--diff-filter=AM', '-z', from, commit).split('\0').filter((f) => CODE.test(f) && !TESTS.test(f) && inside(copy, f)))
    for (const [, start, count] of git(copy, 'diff', '-U0', '--inter-hunk-context=0', '--no-ext-diff', '--no-color', '--no-renames', '--text', from, commit, '--', `:(literal)${file}`).matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) for (let n = 0; n < Number(count ?? 1); n++) out.push({ file, line: Number(start) + n });
  return out;
}

await tool('prove', HELP, { tries: { type: 'string', default: '8' }, faults: { type: 'string', default: 'auto' }, library: { type: 'string' } }, async (name, o, tell) => {
  let said; const say = (exit, a) => { said = { exit, ...a }; };
  if (!['auto', 'own', 'stryker'].includes(o.faults)) throw new Error('--faults is auto, own or stryker');
  const tries = whole('--tries', o.tries, 1, 200), here = process.cwd(), commit = judge(here, name), id = commit.slice(0, 7);
  if (parents(here, commit).length > 1) throw new Error(`${name} is a merge. Ask about the commits inside it`);
  const never = ['Files that are not JavaScript or TypeScript.', 'Code that was taken away, or that this change should have had and does not.', 'Whether a planted fault would matter. One in a comment or a message never does.', ...uncommitted(here)];
    const unsure = (summary, next, findings) => say(3, { summary, next, findings, notChecked: never, tried: 0, planted: [] });
  if (cutOff(here, commit)) return tell(3, { summary: `${id} is as far back as this shallow clone goes, so what it changed isn't known.`, next: 'Run "git fetch --unshallow", and ask again.', notChecked: never, tried: 0, planted: [] });
  if (o.library && !/^(@[\w.~-]+\/)?[\w.~-]+$/.test(o.library)) throw new Error('--library is the name of one library, such as semver');
  if (!o.library) await box(here, commit, async (copy, work) => {
    const passed = git(copy, 'diff-tree', '--root', '-r', '--no-commit-id', '--name-only', '--no-renames', '--diff-filter=AM', '-z', commit).split('\0').filter((f) => CODE.test(f) && TESTS.test(f)); if (passed.length) never.push(`Files that look like tests, by their names: ${passed.join(', ')}`);
    never.push('Lines that import another file.');
    // Two names that differ only in capitals are one file on many computers, so one of them isn't what the commit says.
    const mixed = new Set(git(copy, 'diff', '--name-only', '--no-renames', '-z', commit).split('\0').filter(Boolean).concat([...twins(copy)])), all = added(copy, commit), lines = all.filter((l) => !mixed.has(l.file)); if (lines.length < all.length) { const m = [...new Set(all.map((l) => l.file).filter((f) => mixed.has(f)))].join(', '); return unsure(`This computer can't hold ${m} as the commit has it, so nothing was tried.`, 'Another file may have the same name in different capitals. Try it on a computer that tells them apart, such as one with Linux.'); }
    const use = lines.length > 0 && (o.faults === 'stryker' || (o.faults === 'auto' && listed(copy, work)));
    // Each file is read once. A piece of a string keeps the whole of it in memory, so reading again for every line kept a copy of the file for every place.
    const texts = new Map(), textOf = (file) => { if (!texts.has(file)) texts.set(file, readFileSync(join(copy, file), 'utf8').split('\n')); return texts.get(file); };
    const places = lines.flatMap(({ file, line }) => {
      const text = textOf(file)[line - 1]; if (/^\s*(\/\/|\/?\*)/.test(text)) return []; if (PATHS.test(text)) return [];
      return SWAPS.flatMap(([find, put]) => [...text.matchAll(new RegExp(find, 'g'))].map((m) => ({ file, line, was: text.trim(), now: text.slice(0, m.index) + (typeof put === 'string' ? put : put(m[0])) + text.slice(m.index + m[0].length) })));
    });
    if (!use) never.unshift(`Any other kind of mistake. ${KINDS}.`);
    if (!use && !places.length) { unsure(`${id} added no line this tool can plant a fault in. ${KINDS}.`, 'Nothing was proved. Check this change another way.'); said.empty = true; return; }
    if (!o.test) return unsure(use ? 'Stryker could plant faults here, but there is no test command to check its word against.' : `There are ${places.length} places to plant a fault, but no tests to notice one.`, 'Run it again with --test "<your test command>".');
    if (o.setup) { const s = await shell(work, o.setup, o.timeout); if (!s.ok) return unsure('The setup command failed, so nothing was tried.', 'Fix --setup and run it again.', [{ what: reason(s) }]); }
    const found = use ? installed(copy, work) : undefined;
    if (use && !found) return unsure("This project uses Stryker, but it isn't installed in the copy.", 'Add --setup "npm ci", or whatever this project uses. Or say --faults own, for a few simple faults without it.');
    const before = await shell(work, o.test, o.timeout); if (before.late) return unsure('The tests ran out of time with nothing planted, so nothing was learnt.', 'Give it longer with --timeout, or name a quicker set of tests.');
    if (!before.ok) return unsure('The tests already fail, so a planted fault would prove nothing.', 'Get the tests passing, or correct --test, and run it again.', [{ what: reason(before) }]);
    const again = async () => (await shell(work, o.test, o.timeout)).ok, unsteady = () => unsure('The tests pass once, then fail in the same copy with nothing planted, so "noticed" would mean nothing.', 'Make --test clean up after itself, then run it again.');
    /* Our own faults, spread over the places given, so that the same commit always gets the same ones. */
    const sow = async (places) => {
      const step = Math.max(1, places.length / tries), chosen = Array.from({ length: Math.min(tries, places.length) }, (_, i) => places[Math.floor(i * step)]), planted = [], late = [], broken = [];
      for (const p of chosen) {
        const path = join(copy, p.file), was = readFileSync(path, 'utf8'), lines = was.split('\n'), where = `${p.file}:${p.line}`; lines[p.line - 1] = p.now; const text = lines.join('\n');
        const kind = kindOf(p.file, was); if (kind && !parses(text, kind)) { broken.push(where); continue; }
        edit(path, text); const r = await shell(work, o.test, o.timeout); edit(path, was);
        if (r.late) late.push(where); else planted.push({ where, was: p.was, became: p.now.trim(), noticed: !r.ok, ...(p.guess ? { guess: true } : {}) });
      }
      return { chosen, planted, late, broken };
    };
    /* What Stryker said, and what that is worth. Only a clean sweep of everything it was asked to try is a pass. */
    const withStryker = async (s) => {
      const by = `Stryker ${found.version}`, own = ' Or say --faults own, for a few simple faults without it.';
      if (s.failed) return say(3, { summary: `${s.failed}, so nothing was proved.`, next: `${s.late ? (s.own ? 'Give it longer with --timeout.' : 'It has no settings here, so it ran every test for every fault. Settings for your test runner make it far quicker.') : 'Get Stryker running by itself in this project first.'}${own}`, notChecked: never, by, tried: 0, planted: [] });
      const parse = (path, was, text) => { const kind = kindOf(path, was); return !kind || parses(text, kind); }, word = await doubt({ work, planted: s.planted, test: o.test, seconds: o.timeout, parses: parse });
      // Stryker leaves some logic out: a changed number, or part of a longer expression. Where it gave no verdict we plant our own, on every such line.
      const babel = parser(found), at = (p) => `${p.file}:${p.line}`, wanted = new Set(lines.map(at)), lineJudged = new Set(s.planted.map((p) => p.where)), gaps = [], code = new Set();
      for (const file of new Set(lines.map((l) => l.file))) {
        if (s.outside.includes(file)) continue; const known = babel && read(babel, copy, file);
        if (known) { gaps.push(...known.places.filter((p) => wanted.has(at(p)) && !p.owners.some((w) => s.judged.has(w)))); for (const l of known.code) if (wanted.has(`${file}:${l}`)) code.add(`${file}:${l}`); }
        else { gaps.push(...places.filter((p) => p.file === file && !lineJudged.has(at(p))).map((p) => ({ ...p, guess: true }))); for (const l of lines) if (l.file === file) code.add(at(l)); }
      }
      const first = gaps.filter((p, i) => gaps.findIndex((q) => at(q) === at(p)) === i), extra = await sow(first.length >= tries ? first : [...first, ...gaps.filter((p) => !first.includes(p))].slice(0, tries));
      const tried = new Set([...lineJudged, ...s.late, ...s.byComment, ...extra.chosen.map(at)]), skipped = first.filter((p) => !extra.chosen.includes(p)).map(at), bare = [...code].filter((l) => !tried.has(l) && !skipped.includes(l)), unread = [...new Set(gaps.filter((p) => p.guess).map((p) => p.file))];
      s.late.push(...extra.late);
      if (!await again()) return unsteady();
      const planted = [...s.planted.map(({ at, ...p }) => p), ...extra.planted], missed = planted.filter((p) => !p.noticed), sure = missed.filter((p) => !p.guess), n = planted.length, spots = new Map(); for (const p of missed) spots.set(p.where, [...(spots.get(p.where) ?? []), p]);
      const changed = git(copy, 'diff-tree', '--root', '-r', '--no-commit-id', '--name-only', '--no-renames', '-z', commit).split('\0').filter(isSettings), rows = [...spots].map(([where, all]) => ({ where, what: `"${all[0].was}" became "${all[0].became}", and ${all[0].reached === false ? 'Stryker found no test that runs it' : 'the tests still passed'}${all.length > 1 ? `. ${all.length - 1} more like it on this line` : ''}` }));
      const doubts = word.wrong.map((p) => ({ where: p.where, what: `Stryker says "${p.became}" was noticed, but your test command passes with it in` })).concat(word.over.map((p) => ({ where: p.where, what: `Stryker says "${p.became}" was missed, but your test command fails with it in` }))), list = (a) => [...new Set(a)].slice(0, 8).join(', ') + (new Set(a).size > 8 ? ` and ${new Set(a).size - 8} more` : '');
      const notChecked = [...(rows.length > 20 ? [`${rows.length - 20} more lines with a gap aren't listed here. They are in "planted", with --json.`] : []), ...(s.late.length ? [`Faults that ran out of time: ${list(s.late)}. They may have been noticed, or the computer may have been busy.`] : []), ...(s.byComment.length ? [`Faults that Stryker was told to skip: ${list(s.byComment)}`] : []), ...(s.bySettings ? [`${s.bySettings} faults of kinds that this project's Stryker settings leave out.`] : []), ...(s.broken.length ? [`${s.broken.length} faults that would not run at all: ${list(s.broken)}`] : []), ...(s.unknown ? [`${s.unknown} faults Stryker gave no verdict on.`] : []), ...(skipped.length ? [`Changed lines we could plant a fault on, and didn't: ${list(skipped)}`] : []), ...(gaps.length - extra.chosen.length - skipped.length > 0 ? [`${gaps.length - extra.chosen.length - skipped.length} more places on lines that had a fault tried.`] : []), ...(unread.length ? [`Whether a fault is in a word, a comment or a type, in files that couldn't be read: ${list(unread)}`] : []), ...(s.spare.length ? [`Stryker settings that aren't in use: ${s.spare.join(', ')}`] : []), ...(bare.length ? [`Changed lines where nothing was planted: ${list(bare)}`] : []), ...(s.outside.length ? [`Files outside the folder you ran it from: ${list(s.outside)}`] : []), ...(changed.length ? [`Whether this change to Stryker's own settings hides anything: ${changed.join(', ')}`] : []),
        ...(word.tried ? [`Stryker's word on most of them. ${word.tried} it called noticed ${word.tried === 1 ? 'was' : 'were'} tried again with your test command.`] : []), ...(s.own ? [`Whether Stryker runs the same tests as --test. It follows ${s.own}.`] : []), ...never], tail = { notChecked, by, tried: n, planted };
      if (sure.length && !word.over.length) return say(1, { summary: `${missed.length} of ${n} planted faults ${missed.length === 1 ? 'was' : 'were'} noticed by nobody, on ${spots.size} ${spots.size === 1 ? 'line' : 'lines'}.`, findings: [...rows.slice(0, 20), ...doubts], next: 'For each place, add a test that fails with the fault in, or say why it cannot matter.', ...tail });
      const why = !n ? 'No fault could be planted that would still run.' : doubts.length ? 'Stryker and your test command disagree about what is noticed.' : !word.tried ? "Nothing Stryker said could be tried again, so its word wasn't checked." : missed.length ? 'A fault got through, but it may be in a word or a type and not in the logic.' : skipped.length ? `${skipped.length} changed ${skipped.length === 1 ? 'line has' : 'lines have'} had no fault tried.` : s.late.length ? `${s.late.length} of ${n + s.late.length} faults ran out of time.` : s.byComment.length ? `Stryker was told to skip ${s.byComment.length} of the faults in this change.` : s.unknown ? `Stryker gave no verdict on ${s.unknown} faults.` : changed.length ? "This change also edits Stryker's settings, so it could have hidden a gap from itself." : s.outside.length ? `Nothing was planted in ${list(s.outside)}, which is outside the folder you ran it from.` : '';
      if (why) return say(3, { summary: why, findings: [...doubts, ...rows.slice(0, 20)], next: doubts.length ? 'See whether they run the same tests, and whether the tests always give the same answer. If the tests run built files, --test must build them first.' : skipped.length ? `Run it again with --tries ${Math.min(200, first.length)}.` : s.late.length ? 'Look at those places. Try again when the computer is quiet.' : `Read what wasn't checked, and look at it another way.${own}`, ...tail });
      return say(0, { summary: n === 1 ? 'The one fault planted was noticed.' : `All ${n} planted faults were noticed. ${s.planted.length} came from Stryker.`, next: 'Read what was planted. It knows more kinds of fault than we do, and still not every kind.', ...tail });
    };
    // First an edit that changes nothing. If the tests object to that, they would "notice" anything.
    const first = join(copy, lines[0].file), unedited = readFileSync(first, 'utf8'); edit(first, `${unedited}\n// nothing\n`); const harmless = await shell(work, o.test, o.timeout); edit(first, unedited);
    if (!harmless.ok) return unsure('The tests pass, then fail after an edit that changes nothing, so "noticed" would mean nothing.', 'Use a --test that can run twice in one folder, and that doesn\'t check for edited files.', [{ what: reason(harmless) }]);
    if (found) facts.versions.stryker = found.version ?? 'unknown';
    if (found) return withStryker(await plant({ copy, work, found, lines, test: o.test, seconds: o.timeout * 10 }));

    const { chosen, planted, late, broken } = await sow(places);

    if (!await again()) return unsteady();
    if (chosen.some((p) => !/^\.(m|c)?js$/.test(extname(p.file)))) never.push('Whether a fault in a TypeScript or JSX file only broke its grammar. Any test would notice that.');
    const missed = planted.filter((p) => !p.noticed), n = planted.length, left = places.length - chosen.length;
    const tail = { tried: n, planted, notChecked: [...(left ? [`${left} more ${left === 1 ? 'place' : 'places'}. Raise --tries to try them.`] : []), ...(broken.length ? [`Places where the fault would only have broken the grammar: ${broken.join(', ')}`] : []), ...(late.length ? [`Places where the tests ran out of time: ${late.join(', ')}`] : []), ...never] };
    if (missed.length) return say(1, { summary: `${missed.length} of ${n} planted ${n === 1 ? 'fault was' : 'faults were'} noticed by nobody.`, findings: missed.map((p) => ({ where: p.where, what: `"${p.was}" became "${p.became}", and the tests still passed` })), next: 'For each place, add a test that fails with the fault in, or say why it cannot matter.', ...tail });
    if (late.length || !n) return say(3, { summary: late.length ? `${late.length} of ${chosen.length} planted faults ran out of time.` : 'No fault could be planted that would still run.', findings: late.map((where) => ({ where, what: 'the tests did not finish' })), next: late.length ? 'Give it longer with --timeout, and run it again.' : 'Nothing was proved. Check this change another way.', ...tail });
    return say(0, { summary: n === 1 ? 'The one planted fault was noticed.' : `All ${n} planted faults were noticed.`, next: 'Read what was planted. It is a sample, so a gap you can see there is still a gap.', ...tail });
  }).catch((e) => { if (!(e instanceof Moved)) throw e; unsure('The setup or test command put something else where a changed file was, so nothing more was planted.', 'It may be a link to a real file outside the copy. Use a --setup and --test that leave the project\'s own files where they are.'); });
  // Then the libraries it moved, in a copy of their own.
  const code = said, moved = await box(here, commit, (copy, work) => libraries({ copy, work, commit, only: o.library, test: o.test, setup: o.setup, seconds: o.timeout, tries })), out = ({ exit, empty, ...a }) => tell(exit, a);
  if (!moved) return out(code);
  if (!code || code.empty) return out({ ...moved, notChecked: [...moved.notChecked, ...(code ? ['Code this commit changed, if any. It added no line this tool can plant a fault in.'] : ['Anything but this library.'])] });
  const first = [1, 3, 0].find((e) => code.exit === e || moved.exit === e), next = [code, moved].filter((a) => a.exit === first).map((a) => a.next);
  out({ ...code, exit: first, summary: `Code: ${code.summary} Libraries: ${moved.summary}`, findings: [...(code.findings ?? []), ...moved.findings], next: [...new Set(next)].join(' '), notChecked: [...new Set([...code.notChecked, ...moved.notChecked])], tried: code.tried + moved.tried, planted: [...code.planted, ...moved.planted] });
});
