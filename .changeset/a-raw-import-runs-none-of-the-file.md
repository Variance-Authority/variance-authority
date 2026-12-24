---
"@variance-authority/sense": patch
"@variance-authority/mcp": patch
"@variance-authority/cli": patch
---

Importing a file as text, such as with `?raw`, no longer marks the file as run whole. A test that loaded the text is selected by an edit anywhere in the file, and the tests that ran the file's code keep the functions they ran, where before one such import dropped them from the record. A raw loader under webpack or Rspack is recorded the same way instead of being refused. `variance covering` says of a file with no recorded line that the suite declares it or a module the test file loaded imported it as text, with `held` now `unrecorded` where it was `declared`, and `variance_ran` names a module that holds only a file's text. A page built before an edit and recorded after it now depends on the text it was built from, so the edit selects its tests, where it could skip them. Record again with this release to get the functions back.
