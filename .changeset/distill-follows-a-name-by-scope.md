---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

`variance distill` no longer says that a line uses an import when the name on it is a parameter or a local variable spelled the same.

`variance select` no longer runs a test because a parameter or a local variable is spelled like the constant that changed.
