---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
"@variance-authority/help": patch
---

`variance select` no longer runs a test on your branch only because the mainline's own commits reach it. When the published record is behind your merge base, those commits still count as changed, but a test runs on the branch only when your change may reach it too. `select` says how many test files it left to the mainline, and between which commits; the push to the mainline runs them. A changed lockfile, `package.json` or `before` file, a deleted file, or a code or component file outside the import graph leaves nothing. `@variance-authority/sense/names` exports `UNREAD_CODE_EXTENSIONS`, the code and component formats no reader here opens. The containment figures of `@variance-authority/help` now count changes to `.astro`, `.marko`, `.coffee` and `.elm` files.
