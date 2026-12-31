---
name: keelweave-prove
description: If this change were wrong, would a test say so? Plants small faults in the lines you added, one at a time, in a throwaway copy, and watches whether your tests notice. Uses Stryker to plant them if your project has it. If the commit upgrades a library, it also takes that library away, to see if any test depends on it. Use when a commit adds or changes logic or upgrades a library, somebody asks whether the tests are any good, or tests pass and nobody knows if they would have failed. Not for measuring a whole project's tests, or languages other than JavaScript and TypeScript.
compatibility: Needs git and Node 22 or newer, on macOS or Linux.
---

# If this change were wrong, would a test say so?

**Alpha.** So far it has only been tried on projects by one author. Without Stryker, its faults are few and simple.

Run the program beside this file, from inside the project being asked about:

```bash
node <this folder>/scripts/prove.mjs <commit> --test "<the project's test command>" --json
```

- Find the test command in the project. If it doesn't name one, ask the person, or say which one you chose and why. If packages must be installed first, add `--setup "npm ci"`, or whatever the project uses.
- `--test` and `--setup` run with your permissions. Don't use this on code the person wouldn't run themselves.
- `--help` lists every flag.

## Reading the answer

Exits: 0 passed, 1 found something, 2 asked wrongly, 3 unsure (not a pass).

1. Tell the person `summary`, then each of `findings`.
2. Read `planted`, even on a pass. If you can see a mistake it did not try, say so. If `by` names Stryker, it tried many kinds. If not, it is a small sample. An entry with a `library` means that library was taken away. If that was noticed, the tests need it, and may still miss a wrong answer from it.
3. **Always tell them `notChecked`**, even on a pass.
4. Exit 3 means nobody knows yet. Never report it as a pass.
5. `next` is a suggestion. Ask before changing their project.
6. If the answer will be kept or passed on, keep `asked`, `judged` and `versions` with it, so that somebody else can get it again.
