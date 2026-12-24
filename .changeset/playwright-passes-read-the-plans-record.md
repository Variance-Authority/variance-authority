---
"@variance-authority/playwright-test": patch
"@variance-authority/sense": patch
---

A Playwright shard handed the plan's record by `variance carry receive` reads it
in every pass, as a Jest or Vitest shard does. A second pass no longer reads the
record the first one wrote and stops, so a shard can run its near files first
and its far ones after. A Playwright or Rstest shard handed that record also
runs a file the record does not place, such as a new one, in its first pass
alone, where every pass ran it.
