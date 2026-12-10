---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance proves` counts a test as failed under a break when its runner failed it after its body ran to the end, as Jest does on a snapshot that does not match or on an `expect` in `afterEach`. Such a test read as survived. Verdicts kept by an earlier version are asked again.
