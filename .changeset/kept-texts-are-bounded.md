---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

The cache no longer keeps every uncommitted version of a file that a test run
saw. Each run drops the versions no record needs any more, and the ones that
stay are compressed. The tests selected after an edit are the same.
