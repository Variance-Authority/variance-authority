---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance grow --file <path> [--function <name>]` or `--since <ref>` reads the recorded run for the files a change is in and sorts each recorded function. A function a test of its own package ran is listed to read, with how many own cases and foreign test files ran it, and the first of those cases with their `variance story` commands. Every other function is unguarded — `foreign-only`, `loaded-only` or `unreached`, then `unknown` under its own heading — ranked with the touched package first, with an id stable between runs on unchanged code, and a `red` mark when the change touches it or `pin` when it shares a case with what it touches. A part of a function — a branch, a callback, a nested function — gets its own row when the record says something else of it. A neighbour already read is counted, not listed, in the text and kept in the JSON, and under `--since` the changed files no index parses are counted on one line and not read. It runs no test, and the same record prints the same bytes.

`growArea` in `@variance-authority/sense/test-selection` makes that decision from each suite's reading, and `coveringChange` takes `addresses` to give each region the address that joins it across suites.
