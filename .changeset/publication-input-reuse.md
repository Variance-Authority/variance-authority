---
"@variance-authority/sense": patch
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

`variance index` keeps the code map, the journeys, the dependency lexicon and the questions when an update rewrote only the index's metadata, such as a compaction or a file touched without a change, and binds them to the new index. Each is still made again when a file it read outside the index changes, and keeping one checks only those files: a kept code map opens no part of the index.
