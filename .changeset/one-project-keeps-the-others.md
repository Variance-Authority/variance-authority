---
'@variance-authority/sense': patch
---

A Jest run that takes a file in one of its projects (`--selectProjects`, `--findRelatedTests`) keeps what the other projects recorded of it, and records the file as incomplete, so it is selected on every change until one run has every project that takes it. Before, the run of one project replaced the whole file's record, and an edit only another project entered selected nothing. Projects without a `displayName` are still recorded as one. A Vitest or Rstest run of one project still replaces the file's record.
