---
"@variance-authority/sense": minor
"@variance-authority/help": minor
"@variance-authority/mcp": patch
"@variance-authority/cli": minor
---

`variance ask barrels`, and the `docs_barrels` tool, list the files that export only names they take from other files, most imported first, and under each the imports through it with the file that declares the name, however many re-exports stand between. A barrel a package entry publishes, another package imports, git marks generated or a fixture package holds is left out and counted, and a barrel its package's `sideEffects` names says so. `--from` asks about one barrel or one folder. The answer changes no file.
