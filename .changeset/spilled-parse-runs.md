---
"@variance-authority/sense": patch
---

`variance index` writes the parses its walk encodes to a temporary file beside the index, which it maps when the walk ends, rather than holding them in memory for the whole walk, so the walk's process peaks lower on a large checkout. The file is gone when the update ends, however it ends.
