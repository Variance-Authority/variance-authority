---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`covering --cases last`, `covering --against`, `review` and `coverage` no longer
call a region lost when the case that ran it was left out of a run of part of
its test file. The region is listed as not measured. A case that ran and
stopped entering a region is still lost, also when the rest of its file was
left out.

A region is no longer called gained when it runs now and the base marks a case
that may have run it before. It is listed as not measured at the base, and
`coverage` counts it apart from the regions newly run.

`caseMotion` and `coverageChange` read which cases are not known to run a region
from the two indexes, where they are marked `overwritten`: a case marked
anywhere in a module has not run since the code of that module changed. The
`stands` option is gone. `SuiteChange` has a new count, `unknownBefore`.

When an edit deleted the region a left-out case ran, or wrote another one at its
address, a run of part of the test file now keeps the case, marked on the
nearest region around it.
