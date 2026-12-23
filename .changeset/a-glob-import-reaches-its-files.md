---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance select` runs the tests that load a file through `import.meta.glob` when that file is edited, added or removed. The source index lists an edge from the call to every file below the directory its pattern names whose name ends as the pattern does, for eager and lazy globs and for arrays of patterns. Before, an edited file was printed as `unseen` and its tests were not selected. A file in that directory that the pattern excludes or does not match can select those tests too. A file in a directory the scan excludes, such as `dist/`, gets no edge. A pattern that is not a relative string literal, or an option that changes what the call loads, is counted among what the file leaves unread, and a file added under it still selects no test. `variance restrictions` does not check the files a glob could load. The source index format moves to 70, so the next command builds the index again.
