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
from the newer index, where they are marked `overwritten`: a case marked
anywhere in a module has not run since the code of that module changed. The `stands` option
is gone. `present`, which says whether a test file is still there, is new.

When an edit leaves no place for a region a left-out case ran, because it
deleted the region or wrote another one at its address, the recording keeps the
case as a mark on the module itself.
