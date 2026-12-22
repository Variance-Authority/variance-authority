---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A test is no longer skipped on a source index of an older commit. When the index cannot be updated to the checkout, it may lack the import a change arrives through. `variance select`, with or without `--execution`, then runs every test file when the change holds a file the record holds nothing about, and names that file. A change the record holds whole skips what it did.

`variance run --since` now brings the source index up to the checkout before it narrows. When it cannot, it observes every subject and says why. It used to read the index as last published, so a subject behind a newer import went unobserved.
