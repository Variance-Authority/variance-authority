---
"@variance-authority/sense": minor
"@variance-authority/package": minor
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

In a sparse checkout, a workspace member the cone leaves out of the working tree is listed from Git's index, and its manifest, its `tsconfig.json` and the source its entrypoints open are read from their blobs, and a wildcard subpath opens the files Git's index lists for it, so `ask packages`, `ask symbol`, `ask uses` and `ask search` name it and its published entrypoints as a full checkout of the same commit does, under a sparse index too. The member list has one implementation, in the addon: `variance index` and `@variance-authority/package` read the same list. `@variance-authority/sense` exports `openWorkspace(root)` and `physical(path)`, whose `members()`, `declares()`, `holds(path)`, `text(path)` and `files(dir, pattern)` read the checkout as Git holds it, and `text` says why it does not read a file it holds, such as a blob checkout would rewrite through a filter, which `ask packages` then names; `@variance-authority/package` no longer exports `members` or `declaresWorkspaces` (`openWorkspace(root).declares()` answers it), and reads its members, and the `tsconfig.json` that maps a `dist` entry back to source, through it, so its readings need the native addon. A member entry that is an extglob or holds an escape, or an absolute path, is refused with the file named rather than matched; `variance index` now expands a `{a,b}` entry it used to decline.
