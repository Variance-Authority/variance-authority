---
'@variance-authority/cli': minor
'@variance-authority/sense': minor
---

Shards of one run place one selection

Each CI shard used to read the change from git on its own. When one shard's read failed, for example a fetch in a clone without trees, that shard declined and ran every file while its siblings ran the selection, so a file ran in two shards and combining their records failed. `variance shards --since <ref> --hand <file>` now writes the reading it priced to a file. A seam handed that file in `VARIANCE_AUTHORITY_READING` cuts the shard's selection and placement from it without reading git, and a shard handed a file it cannot read stops and names the file.
