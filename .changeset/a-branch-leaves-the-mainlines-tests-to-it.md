---
"@variance-authority/cli": patch
---

`variance select` no longer runs a test on your branch only because the mainline's own commits reach it. When the published record is behind your merge base, those commits still count as changed, but a test runs on the branch only when your change may reach it too. `select` says how many test files it left to the mainline, and between which commits; the push to the mainline runs them. A changed lockfile, `package.json` or `before` file, a deleted file, or a code file outside the import graph leaves nothing.
