---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

`variance distill` no longer names an import as the reason a test file loads a module when that test file's setup file loads the module too. Where only the setup file brings a module in, it names the setup file's own import.
