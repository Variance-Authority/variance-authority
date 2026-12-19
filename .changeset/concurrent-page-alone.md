---
'@variance-authority/cli': patch
'@variance-authority/report': patch
'@variance-authority/sense': patch
---

`variance view --concurrent` writes a page of the unmerged work that touches this checkout's change alone, and reads nothing else: no record, no history, no share, no forge. It reads each other worktree within the packages this checkout edits, and finds the branches of the mainline's remote that edit them by one walk of the unmerged commits, each then read from where it left the mainline; a branch last committed before the `--since` window, 14 days by default, is counted and never read. Its cost follows the work near the change, not the size of the repository or how many branches it keeps. In a worktree just cut, with no source index, it draws the packages from the manifests above their files, so the first run there no longer fetches the share's history first, which took minutes. `view live --concurrent` still adds every worktree and open pull request to the whole page. `@variance-authority/sense` adds `unmergedTouching` and `packagesHolding`.
