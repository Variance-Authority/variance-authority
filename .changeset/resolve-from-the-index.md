---
"@variance-authority/sense": minor
---

In a Git checkout, `variance index` resolves every import against the files Git lists, tracked and untracked, and reads the disk only for what Git could not answer: a file it could not hash, a path through a symbolic link it lists, and a path outside ASCII. A bare import of a package in the same workspace reaches the directory the member list (`workspaces`, or `pnpm-workspace.yaml`) names for it, so the index is the same before and after an install. An import of a file Git does not list — a generated file `.gitignore` covers, a build no `tsconfig` maps, a file inside a submodule — now resolves to nothing, where it used to resolve to the file on disk. A `tsconfig` an `extends` names by a workspace member's package name is reached the same way; one from an installed third-party package is still read from the disk. The records an earlier version cached are read again once.
