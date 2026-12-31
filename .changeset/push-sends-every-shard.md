---
'@variance-authority/cli': patch
---

`variance push` given several shards' reports sends every shard's images: each one is read from beside the report that names it, where all of them were looked for beside the configured report and withheld. `PushOptions` takes `reportDirOf`, a directory for each subject, in place of `reportDir`.
