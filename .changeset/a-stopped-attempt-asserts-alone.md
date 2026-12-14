---
"@variance-authority/sense": patch
---

`variance proves` does not read a Vitest break as proven because of an assertion made by a break attempt it had already stopped. The stopped test function keeps running. When it wakes during a later attempt and makes an async assertion (`await expect(…).resolves`), that assertion belongs to the attempt that made it: no later attempt waits for it, and its failure is taken where it lands.
