# Should you commit codebase-memory's `graph.db.zst` to Git?

After you edit one line of code, Git can show another file as modified:
`.codebase-memory/graph.db.zst`. codebase-memory-mcp can write its knowledge
graph there, so that a teammate can start from your index instead of building
one. Sharing it that way works, but committing it often makes a repository
large, so most teams that want to share it should commit it rarely.

Written in December 2026 from public sources. codebase-memory-mcp and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Why one edited line changes the snapshot

The file is a compressed snapshot of the graph database, and it exists only
because somebody asked `index_repository` for `persistence: true`. From then on,
each later index rewrites it, including the ones the file watcher starts, which
is how a one-line edit can reach it.

In return, a teammate who indexes a clone that contains the snapshot does not
start from nothing: the tool imports it and then applies the changes in that
clone. The person who gains most is one who clones a large repository for the
first time.

## What each commit of it adds

The edited line itself costs Git very little, because consecutive versions of a
text file share most of their lines and compress well together. A compressed
database gives Git little to share, and the project's own
[README](https://github.com/DeusData/codebase-memory-mcp#readme) warns that
every rewrite is stored as a new full blob.

So the size of the snapshot is multiplied by the number of times you commit it.
A 20 MB snapshot committed with 100 pull requests adds about 2 GB, and deleting
the file later does not remove those versions from the history.

## Three ways to handle the file

Since the cost comes from how often the file is committed, you can commit it
less often, store it outside the ordinary history, or not commit it at all:

| Choice | Good for | Cost |
| --- | --- | --- |
| Commit at a release or once a night | Most teams that want to share it | Teammates index the changes since then |
| Track it with Git LFS | A snapshot with every commit | LFS storage, and `git lfs install` for everyone |
| Add `.codebase-memory/` to `.gitignore` | Repositories that index quickly | Each clone builds its own graph |

If you do commit it, two branches can both change the snapshot. The tool also
writes a `.gitattributes` with `merge=ours` in that folder, so check that your
repository defines that merge driver before this happens.

## What a clone can rebuild, and what it cannot

The last row of the table is possible because a graph of source code can always
be built again from the source. The result of a test run cannot, because
somebody has to run the tests. Variance Authority treats the two differently:

- Its [source index](../source-index.md) stays in a cache folder. Each checkout
  builds its own with `variance index`, and CI can cache it between jobs.
- The record of which code each test ran can be published to a
  [share](../sharing.md#what-a-share-stores), so your checkout can read CI's
  latest run.

A share can be a directory, an HTTP endpoint, or
[refs in the same repository](../sharing.md#the-repositorys-own-refs). Those
refs are outside `refs/heads/`, so a clone does not fetch them and no pull
request contains the file. They do use space on the Git host, though, and
each mainline publish is kept at its commit until you run
`variance share --purge-older-than <days>`.

None of this gives a new clone a ready index, which is what the committed
snapshot does. The first `variance index` in a clone reads the source.

## When to stay with codebase-memory-mcp

If the graph is what your agents need, use codebase-memory-mcp, and commit the
snapshot rarely or ignore it. A record of test runs is a different thing to
share: it is useful when people ask "which tests ran this function in CI", and
it needs CI to record the suite first.

As for the modified `graph.db.zst` next to your one-line edit, it is a graph
that can be built again from the source. Leaving it out of that commit costs
your teammates some indexing, while including it adds one more full blob to the
history.
