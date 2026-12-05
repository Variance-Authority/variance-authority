---
"@variance-authority/cli": patch
---

`variance grow` no longer opens with `unguarded: none` when every unguarded row is `unknown`. It opens with their count. When a suite that measured no line of them left rows unknown, the `Unknown:` heading names that suite and says to ask again with `--suite <the suite the test is written in>`, which reads that suite alone and places them, or to run that suite first when it is the one named. The `variance-testing` skill's "Improve a file's coverage" now asks `grow` with `--suite`.
