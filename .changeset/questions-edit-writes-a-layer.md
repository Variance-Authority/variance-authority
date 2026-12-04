---
"@variance-authority/sense": patch
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

After an edit that moves a few packages, `variance index` writes only their questions, as a layer over the questions published before, which stay the file they were: on a 2,000-package workspace, a one-file edit writes 0.3 MB instead of 42 MB. `variance ask` reads the two as one and answers as it would over questions published whole. Once the layer grows to a tenth of the questions under it, they are published whole again. While a layer stands, each question takes about 60 ms longer on that workspace, the time to read the two as one. A store written by an earlier version is written again once.
