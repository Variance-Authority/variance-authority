---
"@variance-authority/sense": patch
---

`variance proves` reads the record once for every test it is asked about, rather than once per test: the recording each suite answers from is found once, and its regions are read in one pass for all the tests. On a test file of 56 tests, measured on an Apple M4 Pro, the read before any run went from 2.0 s to 0.16 s.
