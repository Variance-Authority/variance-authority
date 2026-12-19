---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`variance carry take` preserves test observations from a previous pull request push when main publishes a newer record in between and the checkout holds both histories. Selection compares each retained test with the commit it ran at. The take log names how many test files kept their observations and how many now read from the new mainline record.

Later reads keep the same verified observations through another milestone update. Folding shards records which tests the push observed, including partial runs.
