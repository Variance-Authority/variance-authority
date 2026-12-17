---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance layers --without <importer>:<imported>` says what removing an import would do before you edit anything: which cycles of packages and files it opens, which layers and tiers move, and how many files the importing package stops loading. Each end is a package or a file, and the flag repeats. It reads the imports alone and says it has checked nothing about behaviour. `@variance-authority/sense` answers the same as `layersWithout()`.
