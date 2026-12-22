---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`covering --cases last`, `covering --against`, `review` and `coverage` no longer
call a region lost when the case that ran it was left out of a run of part of
its test file. The region is listed as not measured. A case that ran and
stopped entering a region is still lost, also when the rest of its file was
left out.

`caseMotion` and `coverageChange` read which cases are not known to run a region
from the newer index, where they are marked `overwritten`. The `stands` option
is gone. `present`, which says whether a test file is still there, is new.

The recording marks a left-out case also on the region an edit's lines carry
its old one onto, when the edit wrote or removed another region of that name or
a branch before it.
