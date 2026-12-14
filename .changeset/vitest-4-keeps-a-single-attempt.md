---
"@variance-authority/sense": patch
---

Under Vitest 4 and earlier, whose test cases report no attempts, the record keeps a test's attempt where the test ran once: its state, its error and its duration, read from the test's result. `variance proves` on such a project now reads a break proven, or noticed by its error code, where a test failed on it, rather than failed with no error named. A test run again by a retry or a repeat keeps no attempts, as before, since its earlier ones are not reported.
