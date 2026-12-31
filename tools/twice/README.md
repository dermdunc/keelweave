# keelweave twice

**If this runs twice, or stops halfway, is anything wrong?** Runs a command of yours in a throwaway copy, then runs it again, and looks at what changed. Then stops it partway, runs it again, and compares that with a clean run. It also tries to stop it while a file is open and not yet filled.

**Experimental.** Its core was rewritten on 2026-12-31, and it has only been tried on a few small SQLite jobs.

```
twice: if this runs twice, or stops halfway, is anything wrong?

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

It runs your command for real, several times, with your permissions, and with CI=1 set. The copy doesn't stop it reaching a real service.

Exit codes, the same for every tool:
  0  passed   nothing found, in what was checked
  1  found    something to look at
  2  usage    asked wrongly, or it couldn't start
  3  unsure   it couldn't tell. This is not a pass
```

## What it can't tell you

- See what happens outside the copy, unless --look prints it. A sent email looks like nothing at all.
- Stop at every point. It stops at a few, and says whether it caught the work half done.
- Compare what is different every time, such as a date or a random id. Then it says it can't tell, unless something else is wrong.
- Tell you the first run was right. It only compares one run with another.
- Try two at the same time.

## What it looks like

It works. Run it again, and everything is counted twice.

```
$ keelweave twice a99e943 --do "node tally.mjs" --cuts 0
twice: FOUND. Running it twice leaves something different from running it once.
  - tally.txt  After a second run, it has 3 more lines

Not checked:
  - Stopping halfway. You asked for no cuts.
  - Anything outside the copy: services, databases, messages and files elsewhere. Print them with --look if you can.
  - Whether the first run was right. It only compares one run with another.
  - Two at the same time.
  - A second run on another minute, hour or day. The two here were about a second apart.
  - When files were last changed.
  - Being stopped with Ctrl-C, when a command may tidy up after itself. Every stop here was sudden.
  - Anything the command starts and lets go of completely, so that it carries on alone.
  - The rest of .git, beyond its commits, branches and tags. In node_modules, only names and sizes, and nothing that starts with a dot.

Next: Make it safe to repeat: check for what is there already, or write to one side and swap it in at the end.

To get this answer again:
  asked     twice a99e94329c59249b51d81cdeaded90995c83fab5 --do 'node tally.mjs' --cuts 0
  judged    commit a99e94329c59249b51d81cdeaded90995c83fab5
  versions  keelweave and node, as you have them
```
