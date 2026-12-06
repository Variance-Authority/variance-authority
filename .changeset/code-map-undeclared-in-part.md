---
"@variance-authority/sense": patch
---

`variance index` writes a package's `undeclared` in the code map as a fresh fold does when it updates the map in part and only that package's entries moved. Before, if a `package.json`'s `main` came to resolve to a file that is not counted, with no edit to the manifest, the package's row kept `"undeclared": false` where a fresh fold writes `true`, until the map was folded whole. The update now takes the value from the entries it resolved again, and the map holds the bytes a fresh fold of the same tree writes.
