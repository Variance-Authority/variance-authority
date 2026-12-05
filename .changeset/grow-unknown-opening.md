---
"@variance-authority/cli": patch
---

`variance grow` no longer opens with `unguarded: none` when every unguarded row is `unknown`. It opens with their count. When a declared suite with no record on this machine left rows unknown, the `Unknown:` heading names that suite and says to ask again with `--suite <the suite the test is written in>`; a suite that has a record but measured no line of the file is not offered, since asking again would not place its rows. The `variance-testing` skill's "Improve a file's coverage" now asks `grow` with `--suite`.
