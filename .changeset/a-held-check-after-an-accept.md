---
"@variance-authority/cli": patch
---

The skill's CI setup says what to do when a commit with accepted images has no check: GitHub holds the run for a commit pushed with `GITHUB_TOKEN`, and somebody with write access starts it with **Approve workflows to run**. It said no run was created.

It also no longer says that a run which accepts and commits baselines stays red: the action accepts before it compares, so the run is green when the accepted images render the same way again.
