---
"@variance-authority/cli": patch
"@variance-authority/core": patch
---

`variance run` no longer stops with an error when the `share` section takes its token from GitHub Actions and the job gets none: the job has no `id-token: write`, the pull request is from a fork, or GitHub does not answer. The share is a miss, as it already is when a token variable is not set: an unsharded `variance run` captures and compares every subject, and `variance share` prints the reason. A sharded test run still stops when GitHub was asked for the token and did not issue it, because the next shard may get one and divide the files differently.

`@variance-authority/core/share` exports `statusMiss`, `thrownMiss` and `SHARE_TIMEOUT_MS`, the rules by which a failed request to a share becomes a miss.
