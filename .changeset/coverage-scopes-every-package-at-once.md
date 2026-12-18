---
'@variance-authority/sense': minor
'@variance-authority/cli': minor
---

`variance coverage` lists and counts its source through the native addon's source tree, in one walk over one set of imports. `--packages`, the directories the root config declares entry points for, and `variance view` count every package in one pass, where they walked the whole source index once per package; `--from`, the whole repository and the union of the declared directories are listed by the same walk. On Kibana (115,177 indexed files, 1,574 packages), drawing the tree and counting every package's own and reached source takes 0.42 to 0.52 s, where the walk per package took 91.5 to 98.0 s, with the process peaking at 1.3 GB rather than 2.5 to 5.0 GB.

What changes in the answer:

- A scope follows the module a test loads for real beside its mock, `vi.importActual` or `jest.requireActual`, as every other walk over the source tree does, under `--from` as under `--packages`.
- Each package's row carries its unrecorded files added up, without listing them; the listing stays on the top-level source.
- A declared entry-point directory at the repository root gets its own row, with no directory named.
- Without the addon, or without a source tree, the source count is reported as missed; `--packages` is refused.

`@variance-authority/sense` no longer exports `sourceScope`, `fileSizes` or `SourceScope`: `SourceTree.listScope` lists a scope with its sizes, and `SourceTree.packageScopes` counts every package. It exports `countCoverageByFile`, `countCoverage`'s regions and runs file by file.
