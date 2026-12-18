---
"@variance-authority/sense": patch
---

A selection over a rewritten range charges its lines in one sweep over the module's regions, so its cost grows with the lines times the regions open on each line, plus the regions, rather than with the lines times every region: a whole-file rewrite of a module with 4000 regions charges in about 6 ms, where it took about 490 ms.
