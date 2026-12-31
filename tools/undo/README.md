# keelweave undo

**Can this change be taken out again?** Takes the commit out of your newest version, in a throwaway copy, and runs your tests without it.

**Alpha.** So far it has only been tried on projects by one author.

```
undo: can this commit be taken out again?

Takes one commit out of the newest version, in a throwaway copy, and runs your tests without it.

  undo [commit] --test "<command>" [--at <branch>] [--setup "<command>"] [--timeout 120] [--json]

  commit      the commit to take out. HEAD if not said
  --test      how your project runs its tests. Without it, the answer can't be a pass
  --at        the version to take it out of. HEAD if not said
  --setup     run first in the copy, such as "npm ci". What it leaves running is stopped
  --timeout   seconds allowed for each command
  --json      one JSON answer on stdout, for an agent

Example: undo HEAD~2 --test "npm test" --setup "npm ci"

It runs your project's own commands, with your permissions.

Exit codes, the same for every tool:
  0  passed   nothing found, in what was checked
  1  found    something to look at
  2  usage    asked wrongly, or it couldn't start
  3  unsure   it couldn't tell. This is not a pass
```

## What it can't tell you

- Bring back data. A migration or a sent message doesn't come out with the code.
- See anything your tests don't cover.

## What it looks like

Git sees no clash here. The tests do.

```
$ keelweave undo 091d463 --test "node test.mjs"
undo: FOUND. 091d463 comes out, but the test command fails without it.
  - Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'round.mjs' imported from total.mjs

Not checked:
  - Data: a migration, a sent message or a saved file does not come back with the code.
  - Anything your tests do not cover.
  - Work you have not committed.

Next: Something later may depend on it. Take that out too, or plan to fix forward.

To get this answer again:
  asked     undo 091d46350315669b8b002a3e04a9e499e21d4707 --test 'node test.mjs'
  judged    commit 091d46350315669b8b002a3e04a9e499e21d4707, at a99e94329c59249b51d81cdeaded90995c83fab5
  versions  keelweave and node, as you have them
```
