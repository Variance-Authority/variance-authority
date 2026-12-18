---
'@variance-authority/cli': patch
---

`variance coverage` with `--from`, or with entry points declared, reads only the modules in scope from a record and its base rather than decoding every crossing, so a generated record of 64 million crossings that ran out of the default heap is counted in 136 MB of heap.
