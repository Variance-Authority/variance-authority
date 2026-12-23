---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A shard handed the reading `variance shards --hand` wrote stops before any test when the plan read a record and the shard finds none, or the plan read none and the shard finds one. The error names both and says what to run. Such a shard would split the files by count while the others split them by recorded time, and a test file could run in no shard with every shard green. Give every shard the plan's record with `variance carry hand` and `variance carry receive`. Under Vitest and Jest, a shard that runs several passes needs `carry receive` even when nothing is recorded yet: without it, a later pass finds the record its first pass wrote, which the plan did not read, and stops. Run a handed Playwright shard in one pass: its later pass reads the record its first one wrote, and stops either way.
