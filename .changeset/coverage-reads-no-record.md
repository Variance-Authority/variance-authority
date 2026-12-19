---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

`coverage` and `view` read the source index's packages and names from the addon

`coverage` and `view` used to read every record of the source index into JavaScript, only to ask which packages hold a file and what each recorded file is named. The source tree now answers both questions itself:
- `packageDirectories` gives the packages that hold an indexed file;
- `name` gives a file's name.

The index is brought up to date by `publishedTree`, which reads its state and draws the tree in one open. On a checkout the size of Kibana, for `view` and for `coverage` without `--packages` or `--at-distance`:
- the read falls from about 2.3 s to about 0.35 s;
- the 427 MB of records it held is gone.

Exceptions: `coverage --packages` and `--at-distance` still build their import graph from the records. The package rows and the names are unchanged.
