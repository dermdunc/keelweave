# For agents working in this repository

To use the tools, run `node cli.mjs list --json`. The rest of this file is for changing them.

- Edit the source, then run `node build.mjs`. Don't edit what it writes: each tool's `SKILL.md`, `README.md`, `.claude-plugin/` and copies of `shared.mjs` and `version.mjs`, plus `shared/version.mjs`, `catalog.json`, `site/`, `.claude-plugin/` and the marked part of `README.md`.
- The source is `brand.json`, `planned.json`, `shared/shared.mjs`, each `tool.json`, each tool's own program, and `site.mjs`.
- A tool must work when only its skill folder is copied away. Never import from outside that folder.
- Every answer keeps to the contract in `docs/contract.md`. If you can't tell, exit 3. Never pass on a guess.
- Never commit to `release` by hand. See `docs/releasing.md`.
- No dependencies. No install scripts. No network.
