---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance index` keeps the code map when an update changed only files that hold the same lines and the same imports as before, with none added or deleted: it reads again only the files the update's layer names, and writes a small head beside the map, `source-index.bin.map.head`, rather than the map and its list of shipped files. Any other change folds the map again, as before. The map's format version moves, so the first `variance index` after upgrading folds it once.
