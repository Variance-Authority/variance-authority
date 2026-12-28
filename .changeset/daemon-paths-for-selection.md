---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance select` and test runners can compare against a working tree staged by a
running `variance daemon` for suites with a recorded commit and region coverage.
Use the same Variance cache outside the source watch roots for both processes. The daemon can also prepare the source graph from the same Git tree.
On macOS, start the daemon in an authorized native terminal and
set `VARIANCE_AUTHORITY_CACHE` to the same permitted absolute path in both
the terminal and the runner. Set any configured `cacheRoot` outside the source
watch roots too. If the daemon cannot provide a usable answer,
selection uses the complete checkout comparison.
