---
"@variance-authority/sense": patch
---

`variance python` records a test file as run in part when `-k`, `-m`, `--deselect`, `--lf` or a node id left out one of its tests. The tests left out keep the rows an earlier run gave them, and `variance select` runs the file until a run takes it whole. Before, the file was recorded as finished, so `select` could leave it out for a change only those tests cover.
