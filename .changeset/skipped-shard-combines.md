---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A sharded run combines when every test of one shard was skipped before it started. That shard's record now holds a case index with no case in it, so `variance share` and `variance journeys` fold it with the shards that kept cases, and the combined record names its files in the run. It used to be refused as a shard that kept no cases. A shard whose tests ran and kept no cases is still refused.
