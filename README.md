# Keelweave

**Confidence woven into engineering.** By The Agentic Tekton.

Would you notice? Could you undo it?

Confidence is how quickly you can be wrong and recover. So build it in a way that can be fixed. None of this is new. It is good engineering, and it often gets put off to ship the next feature.

Keelweave is a few small command-line tools that ask about one commit, before you ship it. **This is an alpha.** Read [what we know is weak](#alpha-what-we-know-is-weak) before you lean on it.

<!-- built:tools -->
| Tool | What it asks | How ready |
|---|---|---|
| [`keelweave undo`](tools/undo/README.md) | Can this change be taken out again? | Alpha |
| [`keelweave prove`](tools/prove/README.md) | If this change were wrong, would a test say so? | Alpha |
| [`keelweave twice`](tools/twice/README.md) | If this runs twice, or stops halfway, is anything wrong? | Experimental |
<!-- /built:tools -->

## A two-minute start

You need git, Node 22 or newer, and a project with a test command. There is nothing to install, and Keelweave itself sends nothing anywhere. It isn't on npm yet, so start from a copy of this folder.

1. Go to your own project.
2. Ask whether your last commit could be taken out again. Use your own test command:

   ```bash
   node path/to/keelweave/cli.mjs undo HEAD --test "npm test" --setup "npm ci"
   ```

   `--setup` is there because the work happens in a fresh copy, with no packages in it. Leave it out if your tests need none.
3. Ask whether a test would notice if that commit were wrong:

   ```bash
   node path/to/keelweave/cli.mjs prove HEAD --test "npm test" --setup "npm ci"
   ```

`undo` runs your tests twice. `prove` runs them about a dozen times, so give it a quick set.

Every answer is one of four: **passed**, **found** something, asked **wrongly**, or **can't tell**. "Can't tell" is never a pass. Each answer ends with what it didn't check, and with what you need to get the same answer again.

## What it won't tell you

- **That your change is right, or safe to ship.** A pass means nothing was found, in what was checked.
- **Whether your data would come back.** A migration or a sent message doesn't come out with the code.
- **Anything your tests don't cover.** `undo` and `prove` can only see what your tests see.

Each tool's own page has its full list.

## The copy is not a sandbox

The tools work in a throwaway copy, so your project's files are left alone. That is all the copy does. Your test, setup and `--do` commands run for real, with your permissions. They can reach your files, your network and your services. Don't use this on code you wouldn't run yourself.

## What already exists

- **`git revert`** takes a commit out. `undo` tries it in a copy, then runs your tests with the commit and without it.
- **Mutation testing** plants faults to test your tests. [Stryker](https://stryker-mutator.io) does it for JavaScript and TypeScript, [PIT](https://pitest.org) for Java, and [mutmut](https://github.com/boxed/mutmut) for Python. They know far more kinds of fault than `prove` does. If your project has Stryker, `prove` uses it, and tries some of its answers again.

If you already use these and read what they say, you may not need Keelweave. What it adds is one commit at a time, the same four answers from every tool, and always saying what wasn't checked.

## Alpha: what we know is weak

- **Few projects.** It has only been tried on projects by one author, and only on a Mac. Linux should work, and hasn't been tried. Windows won't.
- **`prove` reads only JavaScript and TypeScript.** Without Stryker, its faults are few and simple. In our own trial, Stryker found far more gaps.
- **`prove` can be slow.** Without Stryker, it runs all your tests again for each fault.
- **`twice` is experimental.** Its core was rewritten on 2026-12-31, after readers got wrong passes out of it. It has only been tried on a few small SQLite jobs.
- **The newest fixes haven't been attacked.** All three tools were changed on 2026-12-31, after agents tried to break them. Nobody has tried to break those last changes.
- **Tests that fail now and then** can give a wrong answer. The tools look for this, and can't always see it.
- **Things may still change,** including flags and names.

## Give it to your agent

Take all of it, or one tool. Each one is a folder that works alone.

| You use | Do this |
|---|---|
| Claude Code | `claude plugin marketplace add path/to/keelweave`, then `claude plugin install keelweave-undo@keelweave` |
| Codex | `codex plugin marketplace add path/to/keelweave`, then `codex plugin add keelweave-undo@keelweave` |
| Anything that reads skills | Copy `tools/undo/skills/keelweave-undo` into its skills folder |
| Anything with a shell | Tell it to run `node path/to/keelweave/cli.mjs list --json` |

[The contract every tool keeps](docs/contract.md) has the exits and the JSON. [A worked example](harness/before-merge.mjs) joins the tools into one answer before a merge.

## Licence

Copyright 2026 The Agentic Tekton. Everything here is under the [Apache License 2.0](LICENSE). You may use, change and sell it. Keep the notices.
