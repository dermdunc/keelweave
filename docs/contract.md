# The contract every tool keeps

Learn one tool and you know them all. So does your agent.

## Exits

| Exit | State | Means |
|---|---|---|
| 0 | `passed` | Nothing found, in what was checked |
| 1 | `found` | Something to look at |
| 2 | `usage` | Asked wrongly, or it couldn't start |
| 3 | `unsure` | It couldn't tell. **This is not a pass** |

Stopped from outside, a tool clears up and exits 130 with no answer. In a text answer, a character that could move the cursor or start a new line is shown as its code, such as `\u001b`.

## The answer

`--json` puts one object on stdout, and nothing else. `--help` is always text.

| Field | Always there | What it holds |
|---|---|---|
| `contract` | Yes | `1`. It goes up if a field changes meaning |
| `tool`, `state`, `exit` | Yes | `exit` is also the exit code |
| `summary` | Yes | One sentence, for a person |
| `findings` | Yes | A list. Each has `what`, and `where` as `file:line` when there is one |
| `notChecked` | Yes | What this answer doesn't cover. Empty only for exit 2 |
| `next` | Yes | The one thing to do now |
| `asked` | Yes | The tool, and every argument exactly as it was given, quoted for a shell |
| `judged` | Yes | The full id of each commit it judged, by the part it played. `undo` has two: `commit`, and the version it was taken out of, `at`. Empty if it never got as far as a commit |
| `versions` | Yes | `keelweave`, `node`, and `stryker` when it planted the faults |

A tool may add fields of its own. `prove` adds `planted`: every fault it tried, and whether it was noticed.

## Getting an answer again

Text answers end with the same three things. Run what `asked` says, with `keelweave` in front or the path to the program in place of its first word. If it named something that moves, such as `HEAD`, or named no commit at all, use the id in `judged` instead. For `undo`, give the other one as `--at`.

- `node` is the one that ran the tool. Your own command may use another.
- It doesn't record your computer, or the versions of anything else your tests use.
- `asked` holds your command as you typed it. If there is a password in it, there is one in the answer.
- Your home folder is written as `~` everywhere else in the answer.

## Rules

1. **Say what wasn't checked, every time.** A pass without its limits is a guess.
2. **Never ask a question.** Everything is a flag, so an agent can't get stuck.
3. **Leave the project alone.** Work in a throwaway copy.
4. **Same question, same answer**, as far as your tests allow. Runs go one at a time, so they can't fight over a port.

The copy isn't a fence. A tool runs your project's own commands with your permissions, so don't point it at code you wouldn't run yourself. When a run ends, what it started is stopped, unless it cut itself loose on purpose.
