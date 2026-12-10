---
"@variance-authority/sense": patch
---

`variance proves` judges a Vitest case's later breaks after one that hangs it inside an awaited assertion, such as `await expect(promise).resolves.toBe(value)`. Before, Vitest waited for that assertion at the end of every later attempt of the case, so attempts that passed read as hung, and the case's breaks were left not judged or needed runs of their own.
