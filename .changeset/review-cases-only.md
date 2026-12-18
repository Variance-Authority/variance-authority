---
'@variance-authority/cli': patch
---

`variance review` reads only the base's case columns to compare cases, takes this commit's cases from the projection it already reads, and reads what every bumped package reaches in one projection. Only the motion step still decodes whole indexes. On a generated record of 64 million crossings, reading the record and its base for the case comparison no longer runs out of the default heap.
