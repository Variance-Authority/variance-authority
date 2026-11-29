---
'@variance-authority/cli': minor
'@variance-authority/sense': minor
---

`covering --since <ref> --cases <test file>` lists only the changed regions the chosen cases reached, each file with the commits since the ref that changed it, and counts the rest in one closing line (`unreached` under `--format json`): the changed files the record says they did not reach, and those it cannot say of — a file with no row, a changed line outside every recorded region, or a region that ran while its module loaded with no graph naming who loaded it. A listed file says how many of its own changes the record cannot place. A region the cases ran only in the text an edit replaced is listed as a suspect, `stood: 'overwritten'`, apart from the regions they entered (`stood: 'entered'`). The summary counts the regions it lists, the overwritten ones apart. When the cases reached none of the change one line says so, and it says no change the record saw explains the failure only when the record measured every changed file. `CommitChange` carries the commit's subject.
