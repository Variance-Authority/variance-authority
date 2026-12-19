---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

`variance view --concurrent` writes a page of unmerged work alone and reads nothing else: no record, no history, no share. In a worktree just cut, with no source index, it draws the packages the unmerged changes edit from the manifests above their files, so the first run there no longer fetches the share's history first, which took minutes. `packagesHolding` in `@variance-authority/sense` reads those packages.
