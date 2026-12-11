---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
"@variance-authority/help": minor
---

`variance ask orient --roles <folder>` says what each counted file under the folder is for: production, test, support or a loose end. The code map derives the roles from the import graph. Production is what a root reaches, and a root is a package manifest's entries, a pattern the root config's `entrypoints` declares under a directory, or, in a package whose manifest offers nothing, the files its own code never imports outside the directories `entrypoints` names. Test is a test by its path that no root reaches; support is what tests reach and no root does; a loose end is what neither reaches. The answer counts each role, names the roots by the files they reach, and lists the loose ends with what imports them. Declaring a loose end's root in `entrypoints` settles it; with `--files`, it names each file's role and roots. No framework is recognised by name. `codeRoles` in `@variance-authority/sense` reads the same answer. A test a pattern in `entrypoints` matches stays a test. The code map reads `entrypoints` for the first time: in a package whose manifest offers nothing, the runtime closure now also starts at what `entrypoints` declares in it, and under a declared directory only where its patterns say, as `coverage --from` reads it.
