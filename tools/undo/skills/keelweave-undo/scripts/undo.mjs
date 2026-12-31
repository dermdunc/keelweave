#!/usr/bin/env node
/* Can this commit be taken out again? Tries it in a throwaway copy. */
import { box, count, cutOff, git, judge, parents, reason, shell, tell, TESTS, tool, twins, where } from './shared.mjs';

const HELP = `undo: can this commit be taken out again?

Takes one commit out of the newest version, in a throwaway copy, and runs your tests without it.

  undo [commit] --test "<command>" [--at <branch>] [--setup "<command>"] [--timeout 120] [--json]

  commit      the commit to take out. HEAD if not said
  --test      how your project runs its tests. Without it, the answer can't be a pass
  --at        the version to take it out of. HEAD if not said
  --setup     run first in the copy, such as "npm ci". What it leaves running is stopped
  --timeout   seconds allowed for each command
  --json      one JSON answer on stdout, for an agent

Example: undo HEAD~2 --test "npm test" --setup "npm ci"

It runs your project's own commands, with your permissions.`;

const never = ['Data: a migration, a sent message or a saved file does not come back with the code.', 'Anything your tests do not cover.', 'Work you have not committed.'];

await tool('undo', HELP, { at: { type: 'string', default: 'HEAD' } }, async (name, o, say) => {
  const here = process.cwd(), commit = judge(here, name), at = judge(here, o.at, 'at'), id = commit.slice(0, 7);
  try { git(here, 'merge-base', '--is-ancestor', commit, at); } catch { throw new Error(`${name} is not part of ${o.at}, so it can't be taken out of it`); }
  if (parents(here, commit).length > 1) throw new Error(`${name} is a merge. Ask about the commits inside it`);
  const unsure = (summary, next, findings) => say(3, { summary, next, findings, notChecked: never });
  const found = (summary, findings, next, more = []) => say(1, { summary, findings, notChecked: [...more, ...never], next });
  const attempt = async (at) => { if (o.setup) { const s = await shell(at, o.setup, o.timeout); if (!s.ok) return { step: 'setup', ...s }; } return { step: 'test', ...await shell(at, o.test, o.timeout) }; };
  if (cutOff(here, commit)) return unsure(`${id} is as far back as this shallow clone goes, so what it changed isn't known.`, 'Run "git fetch --unshallow", and ask again.');
  if (!parents(here, commit).length) return unsure(`${id} is the first commit. Taking it out leaves nothing to test.`, 'Ask about a later commit.');

  await box(here, at, async (without, work) => {
    const names = (...a) => git(...a).split('\0').filter(Boolean), touched = names(here, 'diff-tree', '-r', '--no-commit-id', '--name-only', '--no-renames', '-z', commit), kept = new Set(names(here, 'diff-tree', '-r', '--no-commit-id', '--name-only', '--no-renames', '--diff-filter=M', '-z', commit)), all = new Set(touched);
    const same = twins(without), two = touched.filter((f) => same.has(f)); if (two.length) return unsure(`This computer can't hold ${two.join(', ')} as the project has it, so nothing was tried.`, 'Another file has the same name in different capitals. Try it on a computer that tells them apart, such as one with Linux.');
    // A project can tell git to merge a file its own way, such as by keeping both sides. If later work touched that file too, a clash could be hidden.
    const ruled = (files) => { const w = files.length ? tell(without, files.join('\0'), 'check-attr', '--stdin', '-z', 'merge').split('\0') : []; return files.filter((f, i) => !['unspecified', 'set', 'unset', 'text', 'binary'].includes(w[i * 3 + 2])); }, own = ruled(touched);
    try { git(without, '-c', 'merge.default=text', 'revert', '--no-commit', commit); } catch {
      const clash = git(without, 'diff', '--name-only', '--diff-filter=U', '-z').split('\0').filter(Boolean);
      if (!clash.length) return unsure('Git could not take it out, and did not say which file stopped it.', `Try "git revert ${id}" in a spare copy and read what it says.`);
      const later = (f) => git(here, 'log', '--format=%h "%<(70,trunc)%s"', `${commit}..${at}`, '--', `:(top,literal)${f}`).trim().split('\n').filter(Boolean).slice(0, 5).map((l) => l.replace(/ +"$/, '"')).join(', ');
      return found(`${id} doesn't come out by itself: later work changed the same places.`, clash.map((where) => ({ where, what: `later work changed the same lines, or ones beside them${later(where) ? `. Changed since by: ${later(where)}` : ''}` })), 'Plan to fix forward, or take out the later commits too.', ['Whether the tests would pass once the clash is settled by hand.']);
    }
    // Git follows a file to its new name, so the names it changed count too.
    const landed = names(without, 'diff', '--cached', '--name-only', '--no-renames', '-z', 'HEAD').filter((f) => !all.has(f)), since = own.length || landed.length ? new Set(names(here, 'log', '-c', '--no-renames', '--name-only', '--format=', '-z', `${commit}..${at}`)) : new Set();
    const hidden = [...own.filter((f) => (kept.has(f) ? since.has(f) : touched.some((x) => since.has(x)) || landed.length)), ...ruled(landed).filter((f) => since.has(f))];
    if (hidden.length) return unsure(`This project tells git to merge ${hidden.length === 1 ? 'a file' : 'some files'} its own way, and later work changed ${hidden.length === 1 ? 'it' : 'them'} too, so a clash could be hidden.`, `Try "git revert ${id}" in a spare copy, and read what it leaves in ${hidden.length === 1 ? 'that file' : 'those files'}.`, hidden.map((where) => ({ where, what: "merged by its own rule, from the project's git attributes" })));
    if (!git(without, 'diff', '--cached', '--name-only', 'HEAD').trim()) return unsure(`Taking ${id} out changes nothing. It is empty, or it has been taken out already.`, 'Check that this is the commit you meant.');
    if (!o.test) return unsure(`${id} comes out without a clash, but no tests were run without it.`, 'Run it again with --test "<your test command>".');
    // First with the commit, then without. Without the first, a failure could be an old one. Never both at once: they may want the same port.
    const before = await box(here, at, (_, w) => attempt(w));
    if (before.late) return unsure(`The ${before.step} command ran out of time with the commit in, so nothing was learnt.`, 'Give it longer with --timeout, or name a quicker set of tests.');
    if (!before.ok) return unsure(`The ${before.step} command already fails with the commit in, so taking it out would prove nothing.`, `Get it passing, or correct --${before.step}, and run it again.`, [{ what: reason(before) }]);
    // Without its package.json, npm would climb and run some other folder's tests.
    const out = git(without, 'diff', '--cached', '--name-only', '--no-renames', '--diff-filter=D', '-z', 'HEAD').split('\0'), manifest = `${where(here, '--show-prefix')}package.json`;
    if (out.includes(manifest)) return unsure(`${id} comes out, and takes ${manifest} with it, so the same tests can't be run.`, 'Run it again from a folder that was there before it.');
    const lost = out.filter((f) => TESTS.test(f)), covered = lost.length ? [`What these tests covered. They come out with it: ${lost.join(', ')}`] : [], nothing = () => say(3, { summary: `${id} comes out, but then there are no tests left to run, so nothing was learnt.`, notChecked: [...covered, ...never], next: 'Name tests that were there before it, with --test.' });
    if (count(before) === 0) return unsure('The test command ran no tests, so nothing was learnt.', 'Correct --test, and run it again.');
    const after = await attempt(work);
    if (after.gone) return unsure(`${id} comes out, and takes the folder you ran this from with it, so no tests were run.`, 'Run it again from the top of the project.');
    if (after.late) return unsure(`${id} comes out, but the ${after.step} command ran out of time without it.`, 'Give it longer with --timeout, and run it again.');
    if (!after.ok) return found(`${id} comes out, but the ${after.step} command fails without it.`, [{ what: reason(after) }], 'Something later may depend on it. Take that out too, or plan to fix forward.');
    const ran = count(after); if (ran === 0) return nothing();
    if (ran === undefined && lost.length) return say(3, { summary: `${id} comes out, and takes tests with it. The test command passes without them, but doesn't say whether it ran any others.`, notChecked: [...covered, ...never], next: 'Run it again with a --test that says how many tests it ran.' });
    const parts = git(without, 'ls-files', '-s').split('\n').filter((l) => l.startsWith('160000')).map((l) => l.split('\t')[1]);
    return say(0, { summary: `${id} comes out cleanly, and the tests pass without it.`, notChecked: [...covered, ...(ran === undefined ? ["How many tests ran. The test command doesn't say, so it may have been none."] : []), ...(parts.length ? [`Submodules. They aren't in the copy: ${parts.join(', ')}`] : []), ...never], next: 'Nothing to do. If it goes wrong later, taking it out is an option.' });
  });
});
