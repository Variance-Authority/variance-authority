---
'@variance-authority/sense': patch
---

When a file appears at an entry a package prefers over the one its importers resolved to, `variance index` moves those importers to it, as an index built from nothing does. Before, a value import kept the old entry when `typescript.tsconfig` names a project, and an `import type` or a stylesheet's relative `@use` of a directory kept it always, so `variance reach` over an edit of the preferred file left its importers out until each was edited or the index was deleted.

The first `variance index` after this upgrade reads every file again, once.
