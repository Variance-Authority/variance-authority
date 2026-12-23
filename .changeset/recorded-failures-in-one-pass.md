---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance culprit --records` reads the failures of a run in time that grows with its cases. The time grew with the square of the unfinished test files, so a run that broke thousands of them waited seconds on each record. Reading a record's failures now needs the Sense native addon, and says so where it is not installed.
