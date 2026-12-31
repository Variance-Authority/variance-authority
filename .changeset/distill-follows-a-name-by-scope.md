---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

`variance distill` no longer says that a line uses an import when the name on it is a parameter or a local variable spelled the same.

`variance select` on a branch no longer runs a test because a line the mainline wrote has such a parameter, spelled like something the branch changed. The mainline runs that test.
