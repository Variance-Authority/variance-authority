# Should you commit codebase-memory's `graph.db.zst` to Git?

codebase-memory-mcp can write its knowledge graph to
`.codebase-memory/graph.db.zst`, so a teammate can start from your index instead
of building one. This page explains what that file contains, why committing it
often makes a repository large, and the three ways to handle it.

Written in December 2026 from public sources. codebase-memory-mcp and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## What the file saves your team

The file is a compressed snapshot of the graph database. It is written only
when you ask `index_repository` for `persistence: true`. When a teammate indexes
a clone that contains it, the tool imports the snapshot and then applies the
changes in that clone. The person who gains most is one who clones a large
repository for the first time.

After the file exists, each later index rewrites it, including the ones the
file watcher starts. So Git can show it as modified although you edited one
line of code.

## Why the history grows

Git compresses a text file well across versions, because consecutive versions
share most of their lines. A compressed database gives it little to share. The
project's own [README](https://github.com/DeusData/codebase-memory-mcp#readme)
warns that every rewrite is stored as a new full blob.

The arithmetic is simple. A 20 MB snapshot committed with 100 pull requests adds
about 2 GB, and deleting the file later does not remove those versions from the
history.

| Choice | Good for | Cost |
| --- | --- | --- |
| Commit at a release or once a night | Most teams that want to share it | Teammates index the changes since then |
| Track it with Git LFS | A snapshot with every commit | LFS storage, and `git lfs install` for everyone |
| Add `.codebase-memory/` to `.gitignore` | Repositories that index quickly | Each clone builds its own graph |

The tool also writes a `.gitattributes` with `merge=ours` in that folder. Check
that your repository defines that merge driver before two branches change the
snapshot.

## Separate what you can rebuild from what you cannot

A graph of source code can always be built again from the source. The result of
a test run cannot: somebody has to run the tests. Variance
Authority treats the two differently.

- Its [source index](../source-index.md) stays in a cache folder. Each checkout
  builds its own with `variance index`, and CI can cache it between jobs.
- The record of which code each test ran can be published to a
  [share](../sharing.md#what-a-share-stores), so your checkout can read CI's
  latest run.

A share can be a directory, an HTTP endpoint, or
[refs in the same repository](../sharing.md#the-repositorys-own-refs). Those
refs are outside `refs/heads/`, so a clone does not fetch them and no pull
request contains the file. They do use space on the Git host. Each mainline
publish is kept at its commit until you run
`variance share --purge-older-than <days>`.

This does not give a new clone a ready index. Its first `variance index` reads
the source.

## Which one to choose

If the graph is what your agents need, use codebase-memory-mcp and commit the
snapshot rarely, or ignore it. A record of test runs is a different thing to
share. It is useful when people ask "which tests ran this function in CI", and
it needs CI to record the suite first.
