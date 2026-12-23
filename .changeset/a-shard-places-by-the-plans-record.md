---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A shard handed the reading `variance shards --hand` wrote stops before any test when the plan read a record and the shard finds none, or the plan read none and the shard finds one. The error names both. Before, that shard split the files by count while the others split them by recorded time, so a test file could run in no shard while every shard was green. Give every shard the plan's record with `variance carry hand` and `variance carry receive`. Shards that find the plan's record, or find none where the plan found none, split the files as before.
