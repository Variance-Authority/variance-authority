---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance select` and test runners can stage only the changed paths reported by
a running `variance daemon` when both use the same Variance cache outside the
checkout. On macOS, start the daemon in an authorized native terminal and
set `VARIANCE_AUTHORITY_CACHE` to the same permitted absolute path in both
the terminal and the runner. If the daemon cannot provide a usable answer,
selection uses the complete checkout comparison.
