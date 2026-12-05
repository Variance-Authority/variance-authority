---
"@variance-authority/cli": patch
---

`variance grow` no longer opens with `unguarded: none` when every unguarded row is `unknown`. It opens with their count, and when a declared suite with no record on this machine left them unknown, it names that suite and says to ask again with `--suite <the suite the test is written in>`. The `variance-testing` skill's "Improve a file's coverage" now asks `grow` with `--suite`.
