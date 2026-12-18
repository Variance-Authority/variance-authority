---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

`coverage` and `view` read no source-index record into JavaScript

`coverage` and `view` used to read every record of the source index into JavaScript, only to ask which packages exist and what each recorded file is named. The source tree now answers both questions itself:
- `packageDirectories` gives the packages that hold an indexed file;
- `name` gives a file's git blob name.

The index is brought up to date by reading its state alone. On a checkout the size of Kibana:
- the read falls from about 2.3 s to under 0.5 s;
- the 427 MB of records it held for the whole command is gone.

The package rows and the names are unchanged.
