---
"@variance-authority/cli": minor
---

`"daemon": true` in the `variance.config.json` at the repository root runs the daemon while an agent is connected to `variance serve`, and stops it with the connection. When several agents work in one checkout, one connection runs it and another takes over when that one closes. None is started in CI, with `--just-answer`, or when the server starts below the repository root. Without the key, or with `false`, only `variance daemon` runs one, as before.

`variance serve` now starts with a config that renders nothing, and then serves the workspace tools alone. It refused such a config before.
