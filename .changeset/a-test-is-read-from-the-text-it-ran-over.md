---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance select` compares each test with the text it last ran over, uncommitted edits included, when a later run has landed at another commit. Before, it compared such a test with the commit it ran at. A test that passed over an edit was left out after the edit was committed and then taken back, although it could fail on the text in the tree, and it was selected again over the committed edit it had already passed on. Where the text a test ran over is not kept in this cache, the file is read as changed whole, the tests that ran it are selected, and a note names the file. Where the record does not say which uncommitted edits a test ran over, the test is still read from its commit, and the note says that an edit taken back since is not seen. Two texts that differ but that git writes no hunks for, as when one holds a NUL byte, are no longer read as unchanged, for a test that ran at the record's own commit too.
