---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance select` selects a test that ran over an uncommitted edit once the edit is undone: in a test file, a setup file or a JSON file the code imports, as well as in source. Before, while the checkout stood at the commit the test ran at, an undone edit to a test file, a setup file or a JSON file the code imports selected nothing and was not named. A run now records every file that differed from its commit, and a note names the files whose text the tree no longer holds. An undone edit to a file that no recorded test holds is not named. A file written while the suite ran is recorded as not known, and is read as changed whole. A runs record written by an earlier version does not say which of these files were edited: its tests are read as before, and a note names them until they run again, unless the record names an edited source file. Until those tests run again, `variance covering`, `coverage` and `story` also say it is not known which text such a run ran over, where they used to say it was the commit's own.
