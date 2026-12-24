---
"@variance-authority/playwright-test": patch
"@variance-authority/sense": patch
---

A Playwright shard handed the plan's record by `variance carry receive` reads it
in every pass, as a Jest or Vitest shard does. A second pass no longer reads the
record the first one wrote and stops, so a shard can run its near files first
and its far ones after.

With `VARIANCE_AUTHORITY_PLACE_AT_DISTANCE` not set, a Playwright or Rstest shard
handed that record runs a file the record does not place, such as a new one, only
in the pass that starts at 0 imports, where every pass ran it.
