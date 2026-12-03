---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance index` updates the code map from what moved rather than folding it again. An edit to files the map already counts reads only those files again and derives again only the packages they sit in; the steps over the whole package graph run, over packages, only when a package's sums or a manifest's declared dependencies moved. An edit that moves nothing the map reads, such as a body edit with the same lines and imports, keeps the map; a `package.json` field the map does not read rewrites only the head. The map is one file, so a page or a package's closure that changed rewrites it whole. The index line says how much was done: `updated from what moved: packages derived again: 1, pages changed: 0, files rewritten: map, state, head`. A file added or deleted, a package added or renamed, and a changed `.gitattributes` still fold the map whole. The update starts from a state kept beside the map, `source-index.bin.map.state`, and a head, `source-index.bin.map.head`, names which payloads are current. The map's format version moves, so the first `variance index` after upgrading folds it once.
