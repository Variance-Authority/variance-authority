---
'@variance-authority/cli': minor
'@variance-authority/sense': minor
---

`covering --since <ref> --cases <test file>` lists only the changed regions the chosen cases reached, each file with the commits since the ref that changed it, and counts the changed files they did not reach in one closing line (`unreached` under `--format json`). The summary counts the regions it lists, and when the cases reached none of the change one line says so. `CommitChange` carries the commit's subject, and `coveringChange` takes `chosen` for an index cut to chosen cases, where a graph that names none of them as a loader says they did not load the module.
