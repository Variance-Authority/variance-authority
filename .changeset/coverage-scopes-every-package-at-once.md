---
'@variance-authority/sense': minor
'@variance-authority/cli': patch
---

`variance coverage --packages`, `variance coverage` over the directories the root config declares entry points for, and `variance view` count every package in one pass of the native addon, where they walked the whole source index once per package. On a generated repository of 250 packages and 100,000 files, counting every package's own and reached source takes 0.06 to 0.15 s rather than 4.4 to 4.8 s; on 500 packages and 200,000 files, 0.11 s rather than 19.4 s, with peak memory 0.54 GB rather than 1.3 to 1.6 GB. The figures are of that count alone, over an index already read, not of the whole command.

Each package's row now carries its unrecorded files added up, without listing them; the listing stays on the top-level source. A package's reach follows the module a test loads for real beside its mock, `vi.importActual` or `jest.requireActual`, as every other walk over the source tree does. Without the addon, these counts are refused rather than walked in JavaScript. `@variance-authority/sense` exports `countCoverageByFile`, `countCoverage`'s regions and runs file by file, and `SourceTree.packageScopes`.
