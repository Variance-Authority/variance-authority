---
'@variance-authority/sense': patch
---

A run of part of a test file, under a name filter or cut by a cancel or a failure, no longer replaces the recorded time of the whole file. The cases that ran bring their own time and the rest of the file keeps its time, so sharding and budgets keep seeing a slow file as slow.
