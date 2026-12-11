---
'@variance-authority/cli': patch
---

`variance coverage --packages` names, under the tree of what only other packages' tests ran, the files that hold what no test ran, largest first, and its header says that `own` counts every file in the package's folder a suite loaded. A low `own` share left by one loaded file, such as generated glue, now reads as that file.
