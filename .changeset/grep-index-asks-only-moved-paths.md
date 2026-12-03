---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance index` after a small edit no longer walks the whole Watchman watch to prepare the grep index. Before, it asked Watchman which of the moved files are regular files using only a name expression, and Watchman tests such an expression against every file it watches. Now the answer that said a file moved also says whether it is a regular file, so an edit to files Watchman names makes no second query. Only files reached through a moved directory are looked up again, by path, and with no cap on how many. On this repository, the questions stage after a one-line edit goes from about 0.3 s to about 0.09 s, and the answers are the same as from a cold index.
