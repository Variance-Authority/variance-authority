---
"@variance-authority/sense": patch
---

The source index's segments are mapped read-only rather than copied onto the heap, so `variance index` and every question hold about the index's size less memory. A publish keeps a segment already on disk under its digest.
