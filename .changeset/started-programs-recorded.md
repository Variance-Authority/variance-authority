---
'@variance-authority/sense': minor
---

The coverage record says what is known of the Node programs a test file started

A test that runs a script in a process of its own depends on files the record does
not name. The record (format 15) can now hold, per test file, the Node programs it
started and the module that started each, in new `tests.watch`, `tests.started` and
`started.*` columns. A file whose programs nobody can watch, such as a pytest, Cargo or
JUnit one, says so, and a file from a JavaScript record of format 14 reads as
unwatched. No selection reads the columns yet.
