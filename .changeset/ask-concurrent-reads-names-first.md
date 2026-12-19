---
'@variance-authority/sense': patch
---

`ask concurrent` reads other changes by name, and lines only where files meet

Each other worktree and pull request used to be read as a whole patch, and each untracked file as a diff of its own, one after another. Now every change is first read by the names of the files it touches, all at once and while the pull requests are listed, and only the files two changes share have their lines read. A worktree's untracked files are looked for among this change's files alone. A worktree whose only change is untracked files outside this change is no longer counted among the changes that share nothing, and a file another change names with no lines, such as one whose mode alone moved, is a file both share.
