---
"@variance-authority/sense": patch
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

After an edit that moves a few packages, `variance index` writes only their questions, as a layer over the questions published before, which stay the file they were: on a 2,000-package workspace, a one-file edit writes 0.3 MB instead of 42 MB. `variance ask` answers over the two as it would over questions published whole, and merges nothing: every question, `symbol`, `uses`, `search`, `packages`, `entrypoint` and `gaps`, looks each row up in the layer, then in the questions under it. On that workspace each answers within about 5 ms of the time it takes with no layer. `variance ask gaps` is now answered by the `variance` binary, as the other questions are, and the `docs_gaps` tool gives the same answer through the addon, read from the published snapshot. Once the layer grows to a tenth of the questions under it, they are published whole again. A store written by an earlier version is written again once.
