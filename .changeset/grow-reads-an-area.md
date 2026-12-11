---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance grow --file <path>` with no `--function` and no `--since` now reads the "Values" section of every function of the asked files, in file and line order. The text lists the first `--limit` functions that were not handed a class of value their guards tell apart, with only those classes, and counts the rest; `--format json` keeps every function and says `"every": true`.
