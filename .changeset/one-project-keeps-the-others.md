---
'@variance-authority/sense': patch
---

A Vitest or Jest run filtered to one project (`--project`, `--selectProjects`) keeps what the other projects recorded of a file they also run, and records the file as incomplete, so it is selected on every change until one run has every project that takes it. Before, the run of one project replaced the whole file's record, and an edit only another project entered selected nothing. On Vitest 3 and 4 a left-out project is known by its `test.name`, and a browser instance by its `name`. An Rstest run of one project still replaces the file's record.
