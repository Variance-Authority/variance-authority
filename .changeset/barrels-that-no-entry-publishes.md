---
"@variance-authority/sense": minor
"@variance-authority/help": minor
"@variance-authority/cli": minor
---

`variance ask barrels`, and the `docs_barrels` tool, list the files that only pass on names other files declare, most imported first, and under each the imports through it with the file that declares the name, however many re-exports stand between. A barrel a package entry publishes, or another package imports, is left out and counted, and a barrel whose package declares side effects says so. `--from` asks about one barrel or one folder. The answer changes no file.
