---
"@variance-authority/sense": patch
---

`variance index` updates the code map in part when a `tsconfig.json`, or another file the packages' entries are resolved from outside git's listing, changes, rather than folding it whole. The entries are resolved again, the packages whose entries moved are derived again, and what was read is noted for the next run, so the map holds the bytes a fresh fold of the same tree writes. A change to the files git reads its attributes from still folds the map whole.

An update that counts files new to the map asks git which of them are generated or vendored with one `git check-attr` over those files, rather than an attribute pathspec per file, whose cost grows with the number of files git tracks times the number of files asked: on a checkout of 555k files, 512 files asked took longer than 280 s, and `check-attr` answers them in 0.05 s.
