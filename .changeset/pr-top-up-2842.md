---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`variance carry take` preserves test observations from a previous pull request push when main publishes a newer record in between and the checkout holds both histories. Selection compares each retained test with the commit it ran at. After moving onto the newer mainline record, `take` reports how many test files kept their observations and why the others use the mainline record.

Later reads can retain verified divergent observations through another milestone update. Folding shards records which tests the push measured, including partial runs.
