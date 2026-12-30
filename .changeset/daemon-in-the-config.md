---
"@variance-authority/cli": minor
---

`variance serve` now runs the daemon while an agent is connected to it, and stops it with the connection. `"daemon": false` in the `variance.config.json` at the repository root turns that off. When several agents work in one checkout, one connection runs it and another takes over when that one closes. None is started in CI or with `--just-answer`. With `false`, only a typed `variance daemon` runs one.

`variance serve` now starts with a config that renders nothing, and then serves the workspace tools alone. It refused such a config before.

A setting that only the root `variance.config.json` may hold, such as `daemon` or `suites`, is now refused in a second config file beside it. It was accepted there, while the test runners and `variance select` read only the root file.
