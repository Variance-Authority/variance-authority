---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A test is no longer skipped on a source index of an older commit. When the index cannot be updated to the checkout, it may lack the import a change arrives through. `variance select`, with or without `--execution`, then runs every test file when the record holds no measurement of a changed file, when a file named by a `/// <depends>` loads one, or when the suite declares `precision: "file"` or `"symbol"`, and says which. Any other change is answered by the record alone, so a test that loaded a changed value runs.

`variance run --since` with `source.relations` on now brings the source index up to the checkout before it narrows. When it cannot, it observes every subject and says why. It used to read the index as last published, so a subject behind a newer import went unobserved.
