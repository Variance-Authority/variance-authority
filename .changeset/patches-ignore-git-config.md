---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

Your git config's `diff.*` settings no longer change what `variance` reads from a diff. Before, `diff.srcPrefix` or `diff.dstPrefix` hid changed files, `diff.interHunkContext` counted unchanged lines between two edits as changed, and `diff.orderFile` naming a missing file made git refuse the diff. `variance review` could also miss a package upgraded between the record and the base under `diff.noprefix`. `review`, `select` and `covering --since` read such diffs, and `ask grep` left out the tests beside a line when the order file was missing. In `@variance-authority/sense/checkout`, `diffLines` replaces `DIFF_UNDECORATED`, and `newFileDiff` takes the file alone and runs in the environment `unconfigured` returns.
