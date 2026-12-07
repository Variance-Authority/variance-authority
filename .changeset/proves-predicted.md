---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance proves` now answers a region from the record when every asked test that entered it passed its last recorded attempt with no assertion counted: one row, `predicted: unnoticed by assertion; a crash may still notice`, and none of its breaks is run. Every broken row is labelled `verified:` before its noticed count, as `verified: 1/1 noticed: 1 at test/total.test.ts:5`. A test with no assertion count, from a runner that counts none or a record made before it did, leaves its regions to be broken, and a line under the rows counts those tests, as `1 of 3 tests carries no assertion count in the record`. `ProtectedRegion` carries `predicted` on a predicted row, and `Protection` carries `uncounted`.
