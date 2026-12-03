---
"@variance-authority/sense": patch
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

In a sparse checkout, a tracked file the cone leaves out of the working tree is read from the blob Git's index names for it, or under a sparse index from its directory's tree, rather than recorded as unreadable. The source scan reads it the same way whatever number of files a run reads, and so do the package manifests that name a file's owner, the resolver, `ask uses --consumer`, `ask grep` and `ask orient`: a repository whose cone leaves out code another directory imports answers as a full checkout of the same commit does. A workspace member the cone leaves out is not listed as a package of its own. Where checkout would rewrite such a blob (a smudge filter, `working-tree-encoding`, `ident` or a CRLF line ending, set by any attributes file Git applies, committed or untracked), the file is not read, and its record says why. In a `blob:none` partial clone that holds no blob for such a file, nothing is fetched: its record says it is not held, `ask grep` and `ask orient` say so, and `ask symbol` or `ask uses` that finds nothing names it. `readTexts` reads files' texts, and with a checkout's root reads them as the checkout holds them, for `ask orient`.
