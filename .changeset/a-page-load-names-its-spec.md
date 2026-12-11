---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance covering --file` names the cases of a test file whose run loaded the module, as the record keeps it, on a range that ran only while the module evaluated. A Playwright spec that reached a module through the page it opened, never through an import, was named by no walk of the file graph, so an e2e answer read `0 named tests` for a module the suite had loaded. Text, json and refs now count and list those cases as they do a unit file's: `1 case in 1 test file ran it only while their file imported the module`. The file graph still names every test file that imports the module; a unit answer changes only where the record names a loader no import reaches, such as a setup file. The new `testFilesLoadingFromView` in `@variance-authority/sense/test-selection` reads those test files from a coverage record.
