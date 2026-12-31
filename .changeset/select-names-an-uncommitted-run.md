---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

When every recorded run was over uncommitted files, `variance select` and a test
run with `VARIANCE_AUTHORITY_SINCE` say so, and that the record counts from its
first run at a commit. Before, they said that no execution journal exists, or,
after a Playwright run, that the record holds no coverage. The choice of tests is
the same.
