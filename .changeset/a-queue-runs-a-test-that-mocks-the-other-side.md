---
"@variance-authority/cli": patch
---

`variance select --ran-at` runs a test in the merge queue when one side of the merge makes it mock a file the other side changed. A mock with no factory still loads the file it replaces, to learn its shape, so both sides reach that test.
