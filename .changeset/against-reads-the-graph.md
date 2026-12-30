---
"@variance-authority/cli": patch
---

`variance run --against <ref>` without `--since` needs only `source.dirs` in the config: it reads the file graph itself, and no longer asks for `source.relations: true`. It first brings the source index up to the checkout, and builds it in CI when none was published, so the report no longer misses a component reached through an import newer than the index. When the index cannot be updated, the report gives that reason instead of naming the components an older index reaches, under `--since` too.
