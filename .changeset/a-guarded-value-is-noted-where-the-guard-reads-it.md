---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

A value a guard tests that no parameter holds is now noted where the guard reads it, not where it was declared. `variance grow --function` lists a call tested with no local between, `read() ?? fallback`, as `read()` with what it returned, and a local written again, as a loop writes it, by its name with what it held at the guard, once for each place a guard reads it. A member read of such a local, `base.x`, is a guard of it, which throws on `undefined` and `null`, unless another guard already tests it. A story's `returned` note names the guard's site by line and column, `returned base@4:10=ref1 Object`, and says each value once a case, an object by its kind, so a guard in a loop says what reached it, not every pass. Only a local the function declares itself is noted, never a global or an outer function's binding. A call only a bare condition tests, `if (has(v))` or `!has(v)`, is not noted, and in a compiler's output only a subject the authored code's own guard reads passes through. Before, only a local declared once from a call and never written was noted, after its declaration.
