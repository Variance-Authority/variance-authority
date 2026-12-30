---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

The README of `@variance-authority/sense` and the CLI's skill say that a run prints `declined:` and runs every test file when something imported by a file in the suite's `before` changed, such as a helper or a package, as well as when the file itself did.
