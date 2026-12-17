---
"@variance-authority/sense": minor
"@variance-authority/cli": patch
---

`variance review` of a change to many files answers sooner with the same
answer: it reads the record and the files' texts at the base once for all of
them, where it read both again for each file. A review of 130 changed files of
this repository went from 13.7 s to 6.0 s.

`distancesToSources` answers `distanceToSource` for several places from one
reading of the record, and `distancesFromView` is the same for an open one.
