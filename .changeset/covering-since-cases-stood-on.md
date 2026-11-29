---
'@variance-authority/cli': minor
'@variance-authority/sense': minor
---

`covering --since <ref> --cases <test file>` lists only the changed regions the chosen cases reached, each file with the commits since the ref that changed it, and counts the changed files they did not reach in one closing line (`unreached` under `--format json`). The summary counts the regions it lists, and when the cases reached none of the change one line says so. `CommitChange` carries the commit's subject, and `coveringChange` takes `uncut`, the index before it was cut to chosen cases, so a loaded module whose graph names only cases outside the cut lists no passenger.
