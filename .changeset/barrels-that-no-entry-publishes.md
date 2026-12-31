---
"@variance-authority/sense": minor
"@variance-authority/help": minor
"@variance-authority/mcp": patch
"@variance-authority/cli": minor
---

`variance ask barrels`, and the `docs_barrels` tool, list the files that export only names they take from other files, most imported first, and under each the imports through it with the file to name instead: the first on the way that declares something, loads a module for itself or is named by its package's `sideEffects`, however many re-exports stand before it. A barrel a package entry publishes, another package imports, git marks generated or a fixture package holds is left out and counted, and a listed barrel says when its package declares an entry that leads to no source file, when its package's `sideEffects` names it, and when it loads a module for itself. `--from` asks about one barrel or one folder. The answer changes no file.
