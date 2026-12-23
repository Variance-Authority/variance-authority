---
"@variance-authority/sense": minor
"@variance-authority/distill": patch
---

`variance distill` finds the functions that use an import in one question to the record, so a large generated module that uses its imports everywhere is no longer slow. `innermostAt` is gone from `@variance-authority/sense/execution`, and `DistillRecords` answers `places` in place of `regions`, whose regions no longer carry `kind`, `endLine` or `source`.
