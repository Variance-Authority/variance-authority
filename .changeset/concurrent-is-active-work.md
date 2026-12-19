---
'@variance-authority/core': minor
'@variance-authority/sense': minor
'@variance-authority/help': minor
'@variance-authority/cli': minor
'@variance-authority/report': patch
---

`ask concurrent` and `view --concurrent` read active work, not every unmerged change: the worktrees git wrote to and the remote branches a fetch moved within a window, two hours unless `--since` says (`1h`, `4h`, `3d`). A remote branch is dated by the fetch that moved it, never its commit date: a ref no fetch has logged is counted and not read. `core/span` reads hours (`2h`), and `spanWindow` replaces `spanMilliseconds`: it takes the units its caller allows; `view --since` and `--after` refuse them. A worktree whose git files are older than the window is asked only about the files asked, or for `view --concurrent` this checkout's diff and its packages, and `view --concurrent` reads nothing when this checkout changes nothing. An unmerged branch nobody moved is no longer read, and when the window leaves any work out, the answer counts it and says when the clone last fetched. No forge is asked any more: `gh` and `glab` are not run, and a pull request from a fork is not seen.
