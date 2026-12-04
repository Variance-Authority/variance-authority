---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance grow --file <path>` asked with neither `--function` nor `--since` names no change, so it touches nothing: every unguarded row is now a `pin`, where it used to read `touched, red`, and every row's role is `area`. A test written to cover such a row passes on the code as it is, and `grow --closes <id>` with the same `--file` accepts it once it entered the region, cites a line inside itself and passed every attempt, where it used to refuse it as `passing`. With `--function` or `--since`, the touched rows still read `red`.
