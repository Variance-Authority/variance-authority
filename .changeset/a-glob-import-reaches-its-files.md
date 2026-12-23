---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance select` runs the tests that load a file through `import.meta.glob` when a matching file is edited, added or removed. The source index lists an edge from the call to every file its patterns match, for eager and lazy globs, arrays of patterns and `!` exclusions. Before, an edited file was printed as `unseen` and its tests were not selected. A pattern that is not a relative string literal, one the index may read differently from Vite, such as `*.(ts|tsx)` or `{1..3}.ts`, or an option the index cannot read, is counted among what the file leaves unread. The source index format moves to 70, so the next command builds the index again.
