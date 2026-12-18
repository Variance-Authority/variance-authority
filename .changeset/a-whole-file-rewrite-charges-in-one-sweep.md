---
"@variance-authority/sense": patch
---

A selection over a rewritten range charges its lines in one sweep over the module's regions, so its cost grows with the lines plus the regions, not their product: a whole-file rewrite of a module with 4000 regions charges in about 6 ms, where it took about 490 ms.
