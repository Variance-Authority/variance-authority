---
"@variance-authority/sense": patch
---

A branch's block now carries `guard`: the span of the condition of the `if` it is a side of, and `taken`, the value of that condition that takes it — `true` for the `then`, `false` for the `else`, an implicit one included. `variance proves` takes a branch always by rewriting exactly that span, rather than parsing the file again to find the `if`. The instrumenter crate's `Block` holds it as `guard: Option<Guard>`.
