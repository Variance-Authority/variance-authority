---
"@variance-authority/sense": patch
---

A recorded attempt keeps the name of the error it failed with, where the runner reports one apart from its message; Jest's other reporters find it on the first of a test's `failureDetails`. Under Vitest 4 and earlier, whose test cases report no attempts, the record keeps the one attempt of a test that ran once, with its state, error and duration; a test run again by a retry or a repeat keeps none, since its earlier attempts are not reported. A Jest `test.concurrent` case is recorded with no assertion count, since Jest counts the one `expect` the cases beside it share, and inside a `describe` it is recorded under its full name, as Jest reports it.
