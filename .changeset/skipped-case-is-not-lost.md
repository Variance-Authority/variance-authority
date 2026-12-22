---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`covering --cases last` no longer calls a test lost when the last run left it
out. A run of part of a test file is compared on the tests it ran, and the
answer names the files whose other tests were not compared.

`covering --against`, `review` and `coverage` read a test file run in part the
same way. A region that a test did run past and stopped entering is now lost
there, where it was called not measured.

`@variance-authority/sense/record-upkeep` exports `ranInPart`, the test files a
commit's runs ran only in part with the cases they ran, `caseLeftOut`, whether
that leaves a case out, and the `RanInPart` type. `caseMotion` takes it as
`inPart`.

`@variance-authority/sense/cases` exports `lastRunOf`: which test files the run
that wrote a case index last ran, and at which commit, read without resolving
its cases. It answers `unreadable` where that entry does not parse.
