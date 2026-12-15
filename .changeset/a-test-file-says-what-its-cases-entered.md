---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance covering --file <test file>` still refuses a test file, and now says what its cases entered: how many modules, in which packages, how many cases entered one module and how many entered more than one package, carried as `entered` under `--format json`. No kind of test is inferred from them; whether a case opened a page or started another process is not read, and the refusal says so, as it says why when a record's facts cannot be read. A suite declared `unit` keeps that kind, and a test file of it whose cases entered more than one package is named beside it, as `disagrees` under `--format json`. `testFileEntered` in `@variance-authority/sense` reads the same facts from a recording.
