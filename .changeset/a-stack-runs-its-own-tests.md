---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance select` in a pull request that merges into another pull request's branch runs the tests its own change needs. The tests that only the pull requests below it reach are left to them and counted. When the base branch is not in the checkout, the output names the branch to fetch and those tests run.

A later push of any pull request, stacked or not, no longer runs the tests that its first push left to the mainline. A test that a commit of the branch below now calls into your change through still runs.
