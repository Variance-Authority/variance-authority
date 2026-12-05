---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance index` keeps the dependency lexicon when a `node_modules` it resolves through differs only by entries whose names begin with `.`, such as a tool's `.cache` or a package manager's state file. A package name a manifest can declare never begins with `.`, so such an entry is no dependency. A `node_modules` holding no package counts as no `node_modules` at all, so a fresh worktree without one keeps the lexicon of a checkout whose `node_modules` holds only a tool's cache. A package added, removed or relinked still makes the lexicon again. The lexicon's format version moves, so the first `variance index` after upgrading makes it once.
