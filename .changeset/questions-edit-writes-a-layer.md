---
"@variance-authority/sense": patch
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

After an edit that moves a few packages, `variance index` writes only their questions, as a layer over the questions published before, which stay the file they were: on a 2,000-package workspace, a one-file edit writes 0.3 MB instead of 42 MB. `variance ask` answers over the two as it would over questions published whole. `symbol` and `uses` look each row up in the layer, then in the questions under it, and take as long as they do with no layer. Every other question still merges the two first, which adds about 60 ms on that workspace while a layer stands. Once the layer grows to a tenth of the questions under it, they are published whole again. A store written by an earlier version is written again once.
