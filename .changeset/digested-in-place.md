---
'@variance-authority/sense': patch
---

Recording a module digests its regions in time linear in their lines: a region over about 125 thousand lines no longer fails with `RangeError: Maximum call stack size exceeded`, and a module of 80 thousand functions digests in about 0.1 s instead of 8 s. The digests are unchanged.
