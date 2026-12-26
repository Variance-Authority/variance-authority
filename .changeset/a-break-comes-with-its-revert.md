---
"@variance-authority/cli": minor
---

When a run of your main branch fails, `Variance-Authority/action/revert@v1` finds the merge that broke it with `variance culprit` and opens the pull request that reverts it. You decide whether to merge it. Nothing is opened for a flaky test, for tests that depend on their order, for a broken environment, or when the search cannot tell, and the job's summary says which it was.
