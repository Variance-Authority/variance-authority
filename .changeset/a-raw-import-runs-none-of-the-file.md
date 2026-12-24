---
"@variance-authority/sense": patch
"@variance-authority/mcp": patch
"@variance-authority/cli": patch
---

Importing a file as text, such as with `?raw`, no longer marks the file as run whole. A test that imported the text is selected by an edit anywhere in the file, and the tests that ran the file's code keep the functions they ran, where before one such import dropped them from the record. A raw loader under webpack or Rspack is recorded the same way instead of being refused. `variance covering` says of a file with no recorded line that the suite declares it or a test file imported it as text, and `variance_ran` names a module that holds only a file's text. Record again with this release to get the functions back.
