---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance covering --file` names the cases of a test file whose run loaded the module, as the record keeps it, on a range that ran only while the module evaluated. A Playwright spec that reached a module through the page it opened, never through an import, was named by no walk of the file graph, so an e2e answer read `0 named tests` for a module the suite had loaded. Text, json and refs now count and list those cases as they do a unit file's: `1 case in 1 test file ran it only while their file imported the module`. Where the record names the test files that loaded a module, those are its loaders, and a file that imports it but whose run did not load it is no longer named; the file graph names the importers only where the record names none, as of a journey file handed in by `--execution`. `distill` reads a module the record keeps more than one row for, one per build, as loaded by a test file that loaded it in any of them, where it read the last row alone. The new `testFilesLoadingFromView` in `@variance-authority/sense/test-selection` reads those test files from a coverage record.
