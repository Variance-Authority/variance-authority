---
"@variance-authority/cli": patch
---

A test is no longer skipped on a source index of an older commit. When the index cannot be updated to the checkout, it may lack the import a change arrives through, so `variance select`, with or without `--execution`, now runs every test file the change is read for and says why. With `--local` it runs the tests the record or the older index connects to the change, where it used to drop some that the record alone selects.

`variance run --since` with `source.relations` on now brings the source index up to the checkout before it narrows. When it cannot, it observes every subject and says why. It used to read the index as last published, so a subject behind a newer import went unobserved.
