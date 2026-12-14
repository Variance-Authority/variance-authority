---
"@variance-authority/sense": patch
---

`variance proves` judges a Vitest case's later breaks after one that hangs it inside an awaited assertion, such as `await expect(promise).resolves.toBe(value)`. Vitest would otherwise wait for that assertion at the end of every later attempt of the case, and read attempts that passed as hung.
