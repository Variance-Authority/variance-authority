---
"@variance-authority/cli": patch
---

`variance run --against <ref>` without `--since` needs only `source.dirs` in the config: it reads the file graph itself, and no longer asks for `source.relations: true`. It first brings the source index up to the checkout, so the report no longer misses a component reached through an import newer than the index. When the index cannot be updated, the report gives that reason instead of naming the components an older index reaches, under `--since` too. In CI the index is still a step of the pipeline: with none published, the run names `variance index`.
