---
"@variance-authority/sense": patch
---

`variance proves` no longer reads a Vitest break as proven because of an assertion made by a break attempt it had already stopped. The stopped test function keeps running. When it wakes during a later attempt and makes an async assertion (`await expect(…).resolves`), Vitest used to wait for that assertion as the later attempt ended, and its failure was charged to the later break. Such an assertion now belongs to the attempt that made it: no later attempt waits for it, and its failure is taken where it lands.
