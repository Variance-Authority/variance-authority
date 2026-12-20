---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

Queue shard placement checks the planner's record

A shard stops before placing tests when it cannot read the record the planner used.
When both the planner and shard read no record, the shard places by file count.
