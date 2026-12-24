---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

Your git config's `diff.*` settings no longer change which lines `variance` reads as changed, except `diff.<driver>.binary`, under which git prints no lines. Before, `diff.srcPrefix` or `diff.dstPrefix` hid changed files, `diff.interHunkContext` counted unchanged lines between two edits as changed, and `diff.orderFile` naming a missing file made git refuse the diff. `variance review` could also miss a package upgraded between the record and the base under `diff.noprefix`. `review`, `select` and `covering --since` read such diffs, `select` skipped nothing when the order file was missing, and `ask grep` left out the tests beside a line then too. `covering --since` now names an untracked entry git shows no diff of, such as a link to a directory, where it left it out. In `@variance-authority/sense/checkout`, `diffLines` replaces `DIFF_UNDECORATED`, `diffNames` lists the files two commits hold differently, and `newFileDiffs` reads the diffs of untracked files, where `newFileDiff` and `newFileShown` left running git to the caller.
