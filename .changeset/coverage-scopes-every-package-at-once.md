---
'@variance-authority/sense': minor
'@variance-authority/cli': minor
---

`variance coverage` lists and counts its source through the native addon's source tree, in one walk over one set of imports. `--packages`, the directories the root config declares entry points for, and `variance view` count every package in one pass, where they walked the whole source index once per package; `--from`, the whole repository and the union of the declared directories are listed by the same walk, and what the harness reaches is walked on the same tree: on Kibana, its 1,337 Jest configs take 38 ms and about 1 MB of heap, where the walk over the whole index in JavaScript took 0.67 to 0.69 s and about 197 MB. On Kibana (115,177 indexed files, 1,574 packages), drawing the tree and counting every package's own and reached source takes 0.42 to 0.52 s, where the walk per package took 91.5 to 98.0 s, with the process peaking at 1.3 GB rather than 2.5 to 5.0 GB. `variance view` no longer lists the repository's source file by file, which it never read.

What changes in the answer:

- A scope follows the module a test loads for real beside its mock, `vi.importActual` or `jest.requireActual`, as every other walk over the source tree does, under `--from` as under `--packages`.
- Each package's row carries its unrecorded files added up, without listing them; the listing stays on the top-level source.
- The harness is walked over the source tree's imports, as a package is: the two agree on every edge, a mocked module's real import included.
- A declared entry-point directory at the repository root gets its own row, with no directory named.
- Without the addon, or without a source tree, the source count is reported as missed; `--packages` is refused.

`@variance-authority/sense` no longer exports `sourceScope`, `fileSizes` or `SourceScope`: `SourceTree.listScope` lists a scope with its sizes, and `SourceTree.packageScopes` counts every package, walking the harness from the entries it is given, and `SourceTree.harnessReaches` says which files the harness reaches. It exports `countCoverageByFile`, `countCoverage`'s regions and runs file by file.
