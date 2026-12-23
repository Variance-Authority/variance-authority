---
'@variance-authority/sense': patch
---

A Vitest or Jest run filtered to one project (`--project`, `--browser`, `--selectProjects`) keeps what the other projects recorded of a file they also run, and records the file as incomplete, so it is selected on every change until one run has every project that takes it. Before, the run of one project replaced the whole file's record, and an edit only another project entered selected nothing. On Vitest 3 and 4, a file recorded without cases is kept only when the left-out project sets its `test.name`, or its browser instances their `name`. An Rstest run of one project still replaces the file's record.

Vitest test files are now cut for per-line case records by the same reading of the configuration: `test.root`, `test.exclude` and `test.includeSource` count, where only `test.dir` and `test.include` did.
