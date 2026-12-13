---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

A top-level Java type without `public` is no longer called exported. `variance ask uses --name <Type>` says it is declared, not exported, and that only its package can name it, and still lists each line of its package that names it, under `Named in N places` rather than `Imported in N places`; `ask symbol` says the same, where it used to say the type was exported without being published, and `ask search` lists it among the names declared without being exported. A `public` type keeps its answer. The source index format moves to 67, so the first run after the upgrade reads the workspace again.
