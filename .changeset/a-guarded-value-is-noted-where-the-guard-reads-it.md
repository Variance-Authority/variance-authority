---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

A value a guard tests that no parameter holds is now noted where the guard reads it, not where it was declared. `variance grow --function` lists a call tested with no local between, `read() ?? fallback`, as `read()` with what it returned, and a local written again, as a loop writes it, by its name with what it held at the guard, once for each line a guard reads it on. A member read of such a local, `base.x`, is a guard of it, which throws on `undefined` and `null`, unless another guard already tests it. A story's `returned` note names the guard's site, `returned base@4=ref1 Object`, and says each kind of value once for each entry of the function, so a guard in a loop says what reached it, not every pass. Before, only a local declared once from a call and never written was noted, after its declaration.
