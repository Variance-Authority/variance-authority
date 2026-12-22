---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`covering --cases last` no longer calls a test lost when the last run left it
out. A run of part of a test file is compared on the tests it ran, and the
answer names the files whose other tests were not compared.

`@variance-authority/sense/test-selection` exports `ranInPart`, the test files a
commit's runs ran only in part with the cases they ran, `caseLeftOut`, whether
that leaves a case out, and the `RanInPart` type. `caseMotion` takes it as
`inPart`.
