# keelweave prove

**If this change were wrong, would a test say so?** Plants small faults in the lines you added, one at a time, in a throwaway copy, and watches whether your tests notice. Uses Stryker to plant them if your project has it. If the commit upgrades a library, it also takes that library away, to see if any test depends on it.

**Alpha.** So far it has only been tried on projects by one author. Without Stryker, its faults are few and simple.

```
prove: if this change were wrong, would a test say so?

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

It runs your project's own commands, with your permissions.

Exit codes, the same for every tool:
  0  passed   nothing found, in what was checked
  1  found    something to look at
  2  usage    asked wrongly, or it couldn't start
  3  unsure   it couldn't tell. This is not a pass
```

## What it can't tell you

- Tell you an upgrade is safe. It finds upgraded libraries that no test depends on, and never says a library passed.
- Tell you a test would catch a library giving a wrong answer. If the tests need the library, it says it can't tell.
- Find as much without Stryker. Its own faults are few and simple, and it says how many places it left.
- Tell code from words. It can plant a fault in a message, and that one never matters.
- Tell you a fault matters. Some change nothing anybody could see.
- Stop a program that your tests cut loose on purpose. One can be left running for each fault tried.

## What it looks like

The tests passed before. They pass with this broken too.

```
$ keelweave prove 52323c3 --test "node test.mjs"
prove: FOUND. 5 of 5 planted faults were noticed by nobody.
  - late.mjs:1  "export const late = (hour) => hour >= 23 || hour === 0;" became "export const late = (hour) => hour >= 23 || hour !== 0;", and the tests still passed
  - late.mjs:1  "export const late = (hour) => hour >= 23 || hour === 0;" became "export const late = (hour) => hour < 23 || hour === 0;", and the tests still passed
  - late.mjs:1  "export const late = (hour) => hour >= 23 || hour === 0;" became "export const late = (hour) => hour >= 23 && hour === 0;", and the tests still passed
  - late.mjs:1  "export const late = (hour) => hour >= 23 || hour === 0;" became "export const late = (hour) => hour >= 24 || hour === 0;", and the tests still passed
  - late.mjs:1  "export const late = (hour) => hour >= 23 || hour === 0;" became "export const late = (hour) => hour >= 23 || hour === 1;", and the tests still passed

Not checked:
  - Any other kind of mistake. It plants comparisons, and/or, true/false, plus/minus and whole numbers.
  - Files that are not JavaScript or TypeScript.
  - Code that was taken away, or that this change should have had and does not.
  - Whether a planted fault would matter. One in a comment or a message never does.
  - Lines that import another file.

Next: For each place, add a test that fails with the fault in, or say why it cannot matter.

To get this answer again:
  asked     prove 52323c35b6586fffffd7eb3d2ea2dd604484d809 --test 'node test.mjs'
  judged    commit 52323c35b6586fffffd7eb3d2ea2dd604484d809
  versions  keelweave and node, as you have them
```
