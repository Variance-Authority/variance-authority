---
"@variance-authority/sense": patch
---

`variance proves` reads the record once for every test it is asked about, rather than once per test: the recording each suite answers from is found once, and its regions are read in one pass for all the tests. On a test file of 56 tests, the read before any run went from 9.1 s to 0.4 s.
