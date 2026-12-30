---
"@variance-authority/cli": minor
---

`"daemon": true` in the `variance.config.json` at the repository root runs the daemon while an agent is connected to `variance serve`, and stops it with the connection. When several agents work in one checkout, one connection runs it and another takes over when that one closes. None is started in CI or with `--just-answer`. Without the key, or with `false`, only `variance daemon` runs one, as before.

`variance serve` now starts with a config that renders nothing, and then serves the workspace tools alone. It refused such a config before.

A setting that only the root `variance.config.json` may hold, such as `daemon` or `suites`, is now refused in a second config file beside it. It was accepted there, while the test runners and `variance select` read only the root file.
