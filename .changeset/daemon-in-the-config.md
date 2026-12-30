---
"@variance-authority/cli": minor
"@variance-authority/help": minor
"@variance-authority/mcp": minor
---

`variance serve` now runs the daemon while an agent is connected to it, and stops it with the connection. `"daemon": false` in the `variance.config.json` at the repository root turns that off. When several agents work in one checkout, one connection runs it and another takes over when that one closes. None is started in CI, with `--just-answer`, or outside a git checkout. With `false`, only a typed `variance daemon` runs one.

A daemon no longer makes a deleted cache folder in the checkout again, so deleting a worktree with an agent connected no longer ends in "Directory not empty" while its index is at rest. After you delete the cache folder alone, run `variance index` once and the daemon goes on.

`variance serve` now starts with no `variance.config.json`, or with one that renders nothing, and then serves the workspace tools alone. It refused both before. A file named with `--config` still has to exist.

A setting that only the root `variance.config.json` may hold, such as `daemon` or `suites`, is now refused in a second config file beside it. It was accepted there, while the test runners and `variance select` read only the root file.

A program that starts either server itself can now pass `mainline`, a function that says which branch a question such as `docs_landed` measures from. It is asked at each call, and what it throws is that call's error. `serveWorkspace` also reads a test run over uncommitted edits before it answers what ran, as `variance serve` does.
