---
'@variance-authority/sense': minor
'@variance-authority/playwright-test': minor
'@variance-authority/core': patch
---

The coverage record names the Node programs each test file started

A test that runs a script in a process of its own depends on files the record
does not name. Vitest, Rstest, Jest, `node:test` and Playwright recordings now
keep, per test file, each Node program started and the module that started it, in new
`tests.watch`, `tests.started` and `started.*` columns (record format 15). A pytest or
Cargo file says it cannot be watched, and a record of format 14 opens with every
file unwatched. A command that may run Node without saying which program, such as a
shell line not known to leave Node alone, is kept with no program named. No selection reads the columns yet.

The frame a failed attempt names is now found in a checkout reached through a link, and
at a module's top level after an `await`, and leaves out the query a runner loaded the file by.
