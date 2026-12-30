---
"@variance-authority/cli": patch
---

`variance run --against <ref>` without `--since` needs only `source.dirs` in the config: it reads the file graph itself, and no longer asks for `source.relations: true`. In CI it builds the source index when none was published.
