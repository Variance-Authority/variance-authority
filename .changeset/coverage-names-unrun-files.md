---
'@variance-authority/cli': patch
---

`variance coverage --packages` walks each package down to the files no test ran, largest first, under the tree of what only other packages' tests ran, and its header says that `own` counts every file in the package's folder a suite loaded. A low `own` share left by one loaded file, such as generated glue, now reads as that file.
