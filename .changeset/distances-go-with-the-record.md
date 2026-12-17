---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance carry hand` hands each test file's distance from the change with the record, when the checkout holds a source index. A shard that runs every file then starts the files nearest the change first without building an index of its own: run `variance index --fast-index` once before `carry hand`, and drop it from those shards. A shard whose commit or changed files differ reads its own index instead, and says so when it has none. A shard that selects still needs its own index.
