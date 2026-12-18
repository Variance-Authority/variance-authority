---
'@variance-authority/cli': patch
---

Scanning source files no longer fails with `RangeError: Maximum call stack size exceeded` on a directory tree holding more than about 125 thousand source files.
