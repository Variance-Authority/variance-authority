---
"@variance-authority/sense": patch
---

`variance index` updates the code map in part when a package is added, deleted or renamed, or a `package.json` changes what it offers, rather than folding it whole. The packages are numbered again from the manifests that moved; the files under a package that came or went, the files that import one there, and the files that request a name that came or went are read again, and only the packages they sit in, or that lost a file to another, are derived again. A package added inside another takes the files under it, and deleting it gives them back. The map holds the same bytes a fresh fold of the same tree writes. Only a `.gitattributes` added, removed or changed still folds the map whole among manifest-side changes.
