---
name: keelweave-twice
description: If this runs twice, or stops halfway, is anything wrong? Runs a command of yours in a throwaway copy, then runs it again, and looks at what changed. Then stops it partway, runs it again, and compares that with a clean run. It also tries to stop it while a file is open and not yet filled. Use when a command writes files, sends, charges, imports, builds or migrates, somebody asks whether it is safe to retry, or an agent is about to run something it may have to run again. Not for commands that touch real services, real databases or anything outside the project's own folder.
compatibility: Needs git and Node 22 or newer, on macOS or Linux.
---

# If this runs twice, or stops halfway, is anything wrong?

**Experimental.** Its core was rewritten on 2026-12-31, and it has only been tried on a few small SQLite jobs.

Run the program beside this file, from inside the project being asked about:

```bash
node <this folder>/scripts/twice.mjs <commit> --do "<the command to try>" --json
```

- Find the test command in the project. If it doesn't name one, ask the person, or say which one you chose and why. If packages must be installed first, add `--setup "npm ci"`, or whatever the project uses.
- Every command you give it runs with your permissions. Don't use this on code the person wouldn't run themselves.
- `--help` lists every flag.

## Reading the answer

Exits: 0 passed, 1 found something, 2 asked wrongly, 3 unsure (not a pass).

1. Tell the person `summary`, then each of `findings`.
2. Read `stops`. If none has `half` set to true, nobody has seen this command stopped halfway, whatever else the answer says.
3. **Always tell them `notChecked`**, even on a pass.
4. Exit 3 means nobody knows yet. Never report it as a pass.
5. `next` is a suggestion. Ask before changing their project.
6. If the answer will be kept or passed on, keep `asked`, `judged` and `versions` with it, so that somebody else can get it again.
