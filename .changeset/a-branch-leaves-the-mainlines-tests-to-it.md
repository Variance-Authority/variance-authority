---
"@variance-authority/cli": patch
---

`variance select` no longer runs a test on your branch only because the mainline's own commits reach it. When the published record is behind your merge base, those commits still count as changed, but a test runs on the branch only when your change may reach it too, or when the mainline added the test file. `select` says how many test files it left to the mainline, and between which commits; the push to the mainline runs them. Every test stays on the branch when it changes a lockfile, a `package.json` or a `before` file, deletes a file, or changes a file outside the import graph that is not plain data such as Markdown, JSON or YAML.
