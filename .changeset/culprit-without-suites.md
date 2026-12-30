---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`variance culprit --records` reads the run's records in a project that declares no suites, so its red run gets a verdict and the action can open the revert. It answered that the run kept no record. Which files in the artifact are records follows from the suites the root config declares at the commit the run tested, and a record made at another commit, such as one a restored cache left there, is no longer read as this run's. The command says on stderr how many it passed over. `variance share --from-queue` passes over a record of a suite the checkout does not declare, where one stopped the publish of every other. `@variance-authority/sense/record-location` exports `isRecordFile`, which says whether a file is where a checkout with those suites keeps a record, `@variance-authority/sense/coverage` exports `recordMadeAt`, the commit a record was made at, and `@variance-authority/sense/suites` exports `suitesIn`, the suites a root config read at any commit declares.
