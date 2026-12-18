---
'@variance-authority/cli': patch
---

`variance coverage` with `--from`, or with entry points declared, reads a record and its base through the addon's projection of the modules in scope rather than decoding every crossing. Reading a generated record of 100,000 cases and 16 million crossings, and the same file again as its base, scoped to every 100th module, holds 54 MB of heap after collection rather than 1.7 GB, and takes about 0.27 s rather than 2 to 3 s; the figures are of those two reads alone, not of the whole command.
