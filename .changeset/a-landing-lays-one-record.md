---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`landCases` lands one record, the one `combineRecords` folds a run's shards into, instead of a list of shard records laid one after another. Each shard laid that way re-read and re-wrote every case the shards before it had laid, so landing 256 shards cost about 5.5 s where folding them first and landing once costs about 0.1 s. `variance land` already folded first, so its records do not change.
