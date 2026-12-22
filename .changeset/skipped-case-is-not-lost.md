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
is gone.

A run of part of a test file now marks a case it left out in two situations
where it kept no mark. When an edit deleted the region the case ran, or wrote
another one at its address, the mark goes on the nearest region around it. When
an edit moved no line and the run did not load the edited file, the case is no
longer named as covering the edited region.
