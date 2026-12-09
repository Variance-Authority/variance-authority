---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance proves` calls a test hung under a break in a Vitest run many tests share once that test's attempt has run five times as long as its attempt with nothing broken, at least two seconds, and stops only that attempt: the break's other tests keep their verdicts, and the file no longer waits out a deadline sized for all its tests. A test that Vitest's own timeout used to stop, named "noticed by code", is now named hung when its own deadline comes first. When a shared run goes quiet, the next one runs again only the tests that said nothing, rather than every test of each break they share.
