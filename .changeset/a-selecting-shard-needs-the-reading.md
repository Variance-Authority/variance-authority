---
"@variance-authority/sense": minor
"@variance-authority/playwright-test": minor
"@variance-authority/cli": patch
---

A run under `--shard` that selects with `VARIANCE_AUTHORITY_SINCE` stops before
its first test when `VARIANCE_AUTHORITY_READING` names no reading. Each shard
would otherwise read the change for itself, and two reads can differ, so a
selected test file could run in no shard while the build passed. Write the
reading once with `variance shards --since <ref> --hand <file>` and set
`VARIANCE_AUTHORITY_READING` to that file in every shard. This holds under
Vitest, Jest, Playwright and Rstest, and for a `test:` command with `--shard`
under the `variance/review` action when the action turns selection on.
