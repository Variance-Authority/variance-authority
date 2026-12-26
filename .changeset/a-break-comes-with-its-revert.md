---
"@variance-authority/cli": minor
---

When a job that tests your main branch fails, `Variance-Authority/action/revert@v1` finds the merge that broke it with `variance culprit` and opens the pull request that reverts it. You decide whether to merge it. Nothing is opened for a flaky test, for tests that depend on their order, for a broken environment, or when the search cannot tell, and the job's summary says which it was. The step is part of the job that fails, so it does not wait for the rest of the run.

`variance culprit --run` reads a run that is still going, from the records it has so far, and `--format json` prints its verdicts for a program.
