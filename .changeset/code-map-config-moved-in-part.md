---
"@variance-authority/sense": patch
---

`variance index` updates the code map in part when a `tsconfig.json`, or another file the packages' entries are resolved from outside git's listing, changes, rather than folding it whole. The entries are resolved again, the packages whose entries moved are derived again, and what was read is noted for the next run, so the map holds the bytes a fresh fold of the same tree writes. A change to the files git reads its attributes from still folds the map whole.
