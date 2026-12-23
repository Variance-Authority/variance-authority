---
'@variance-authority/sense': minor
---

The coverage record says what is known of the Node programs a test file started

A test that runs a script in a process of its own depends on files the record does
not name. The record (format 15) can now hold, per test file, the Node programs it
started and the module that started each, in new `tests.watch`, `tests.started` and
`started.*` columns. A pytest or Cargo file says its programs cannot be watched, and
every other file reads as unwatched, a record of format 14 included. No selection
reads the columns yet.
