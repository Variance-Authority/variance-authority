---
"@variance-authority/cli": patch
---

`variance run`, and every command that reads the share, no longer stops with an error when the `share` section takes its token from GitHub Actions and the job gets none: the job has no `id-token: write`, the pull request is from a fork, or GitHub does not answer. The share is a miss, as it already is when a token variable is not set: `variance run` captures and compares every subject, and `variance share` prints the reason.
