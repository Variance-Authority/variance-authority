---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance select` runs the tests that load a file through `import.meta.glob` when a matching file is edited or added. A removed file selects them only where the recording lists that file. The source index lists an edge from the call to every file its patterns match, for eager and lazy globs, arrays of patterns and `!` exclusions. Before, an edited file was printed as `unseen` and its tests were not selected. A pattern that is not a relative string literal, one with a group such as `*.(ts|tsx)` or `@(a|b).ts`, or an option the index cannot read, is counted among what the file leaves unread. The source index format moves to 70, so the next command builds the index again.
