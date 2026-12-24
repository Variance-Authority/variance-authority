---
"@variance-authority/playwright-test": patch
"@variance-authority/sense": patch
---

A Playwright shard handed the plan's record by `variance carry receive` reads it
in every pass. A second pass no longer reads the record the first one wrote and
stops, so a shard can run its near specs first and its far ones after.
