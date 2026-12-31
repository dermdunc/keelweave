# Releasing

**`main` is where we work. `release` is what people install.** Nothing on `main` reaches anybody until it is released.

1. Raise `version` in `brand.json`, run `node build.mjs`, and commit. Before 1.2.3 is ready, it can be `1.2.3-alpha.1`, then `-alpha.2`, `-beta.1` or `-rc.1`.
2. `node release.mjs` says what would go out. `node release.mjs --go` does it, on your machine only.
3. Run the push command it prints. That is the moment people get it.

It refuses if the version hasn't been raised, because people who already have that version would never be offered the change.

**All the tools go out together, with one version.** That is on purpose, while there are few of them.

## If one tool ever needs its own releases

Give it a `version` in its `tool.json`. The build already uses that instead of the shared one. The release command would then need to learn to move one folder onto `release`, instead of everything. People who installed earlier would change nothing.

Do it when a tool has waited for another one to be ready, twice. It costs more than one command: the package that holds every tool would need a release each time as well, and shared code could differ between tools that are out.
