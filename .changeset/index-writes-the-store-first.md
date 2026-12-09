---
"@variance-authority/sense": patch
---

`variance index` writes the parse store before it encodes the index generation, so the two encodings no longer stack: a cold index of a large checkout peaks lower, for a few seconds of wall time.
