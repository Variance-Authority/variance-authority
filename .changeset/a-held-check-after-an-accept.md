---
"@variance-authority/cli": patch
---

The skill's CI setup says what to do when a commit with accepted images has no check: GitHub holds the run for a commit pushed with `GITHUB_TOKEN`, and somebody with write access starts it with **Approve workflows to run**. It said no run was created.
