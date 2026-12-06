---
"@variance-authority/sense": patch
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

`variance index` keeps the code map, the dependency lexicon and the questions when an update rewrote only the index's metadata, such as a compaction or a file touched without a change, and binds the code map and the questions to the new index. Each is still made again when a file it read outside the index changes, and a kept code map opens no segment of the index. The dependency lexicon now also asks git which manifests it tracks on every update, so a manifest git starts tracking is read without a change to the index.
