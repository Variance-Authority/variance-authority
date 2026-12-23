---
'@variance-authority/sense': patch
---

A Vitest run that leaves out a project of a test file (`--project`, `related`, `--changed`) keeps what that project recorded of the file, and records the file as incomplete, so it is selected on every change until one run has every project that takes it. Before, the run of one project replaced the whole file's record, and an edit only another project entered selected nothing. Under `--project`, a file recorded without cases is still replaced, as is any file by an Rstest run of one project. A file with cases in some of its projects and none in another keeps only the first ones' record, however the other was left out.
