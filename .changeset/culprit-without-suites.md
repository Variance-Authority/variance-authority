---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`variance culprit --records` reads the run's records in a project that declares no suites, so its red run gets a verdict and the action can open the revert. It answered that the run kept no record. A record of another commit, such as one a restored cache left in the artifact, is no longer read as this run's. `@variance-authority/sense/record-location` exports `isRecordFile`, which says whether a run wrote the file at a path, in a cache or a copy of one, as its record, of a suite or of none.
