---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

`variance distill` no longer says that a line uses an import when the name on it is a parameter or a local variable spelled the same.

`variance select` no longer runs a test because a parameter or a local variable is spelled like the constant or the import that changed. On a branch, it now also runs a test when a line the mainline wrote calls a parameter that the file hands what the branch changed, or a local read back from a context, a ref or props the file put it in. It used to miss that test unless the two names were the same.
