---
"@variance-authority/sense": minor
"@variance-authority/package": minor
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

In a sparse checkout, a workspace member the cone leaves out of the working tree is listed from Git's index, and its manifest and the source its entrypoints open are read from their blobs, so `ask packages`, `ask symbol`, `ask uses` and `ask search` name it and its published entrypoints as a full checkout of the same commit does, under a sparse index too. The member list has one implementation, in the addon: `variance index` and `@variance-authority/package` read the same list. `@variance-authority/sense` exports `openWorkspace(root)`, whose `members()`, `declares()` and `holds(path)` read the checkout as Git holds it; `@variance-authority/package` no longer exports `members`, and reads its members through it. A member entry that is an extglob or holds an escape, or an absolute path, is refused with the file named rather than matched.
