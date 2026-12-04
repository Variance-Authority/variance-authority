---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance grow --file <path> [--function <name>]` or `--since <ref>` reads the recorded run for the files a change is in and sorts the regions in them: a module row for every file, its functions, and any part the record says something else of. A region a test of its own package, by manifest directory, ran is listed to read, with how many own cases and foreign test files ran it, and the first of those cases, from the nearest test file and then the one more of whose cases ran the region, with their `variance story` commands. Every other region is unguarded — `foreign-only`, `loaded-only` or `unwalked` (a `hole`, where a case stopped before the region, among them), then `unknown` under its own heading — ranked by the touched package, then touched before neighbour before the rest, with an id stable between runs on unchanged code, and a `red` mark when the change touches it or `pin` when it shares a case with what it touches. A part of a function — a branch, a callback, a nested function — gets its own row when the record says something else of it. A neighbour its own tests run is one line under "Neighbours with own tests". Under `--since` every changed file is asked, and the ones no record holds are named on one line. It runs no test, and the same record prints the same bytes.

`growArea` in `@variance-authority/sense/test-selection` makes that decision from each suite's reading, and `coveringChange` takes `addresses` to give each region the address that joins it across suites.
