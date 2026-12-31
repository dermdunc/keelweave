---
name: keelweave-undo
description: Can this change be taken out again? Takes the commit out of your newest version, in a throwaway copy, and runs your tests without it. Use when a commit is about to merge or ship, somebody asks whether a change can be reverted or rolled back, or a bad change needs to come out. Not for undoing anything in the real project (it only tries, in a copy), or data that has already been changed.
compatibility: Needs git and Node 22 or newer, on macOS or Linux.
---

# Can this change be taken out again?

**Alpha.** So far it has only been tried on projects by one author.

Run the program beside this file, from inside the project being asked about:

```bash
node <this folder>/scripts/undo.mjs <commit> --test "<the project's test command>" --json
```

- Find the test command in the project. If it doesn't name one, ask the person, or say which one you chose and why. If packages must be installed first, add `--setup "npm ci"`, or whatever the project uses.
- `--test` and `--setup` run with your permissions. Don't use this on code the person wouldn't run themselves.
- `--help` lists every flag.

## Reading the answer

Exits: 0 passed, 1 found something, 2 asked wrongly, 3 unsure (not a pass).

1. Tell the person `summary`, then each of `findings`.
2. **Always tell them `notChecked`**, even on a pass.
3. Exit 3 means nobody knows yet. Never report it as a pass.
4. `next` is a suggestion. Ask before changing their project.
5. If the answer will be kept or passed on, keep `asked`, `judged` and `versions` with it, so that somebody else can get it again.
