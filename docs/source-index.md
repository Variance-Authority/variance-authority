# The source index format

Two scans of the same unchanged checkout should not do the same work twice. The
**source index** is where the first one leaves its answer for the second.

`variance index` writes the index, and the commands that use the file graph
read it without scanning. Everything in it is derived from the checkout, so a
missing, incomplete or corrupt index costs a scan and cannot change what a scan
finds. It stores the two things a repeated scan would otherwise redo:

- One parse per set of file bytes.
- **One resolved record per file.** It lists that file's outgoing edges, the
  declarations it publishes, and the directories its specifiers looked in.

Both are published together, so no scan can read a parse state and a record
state that never existed at the same time.

[Source orientation](orientation.md) reads the declarations and relations in
that record to find a name inside one import neighbourhood. Test selection reads
the same relations to decide what a change can affect. This page owns the index
itself: how it is produced, cached, invalidated and read.

Read this page to cache the index in CI, to predict what a change to your tree
costs, or to read the bytes from another language.

## Keeping it current

`variance daemon` keeps the index current while you, an agent or git change
files:

```bash
variance daemon
```

It runs until you stop it, one per checkout, and needs no config. If your
agent is connected to `variance serve`, [it may already run](#running-it-with-your-agent).
While it runs it updates the index once when it starts and again after files
change, and prints a line such as `update 3: done in 240 ms` each time, so you do
not run `variance index` yourself. The one exception is after you delete the cache
folder alone: run it once, and the daemon carries on from there. A question from
`variance ask` or from an MCP server in the same directory waits until the index
covers every change made before the question.
A test run that selects tests asks the daemon which files changed, so it does
not look through the checkout itself. The daemon answers that before it updates
the index. If the run then needs the index to choose its tests, it waits for the
update as a question does. A daemon started in one folder of a repository keeps
the index current but gives test runs no such list, and they look for themselves.

The daemon can run outside an agent's sandbox while the agent's questions and
test runs stay inside it. The sandbox has to let them write in the cache folder
that holds the index, `node_modules/.cache/variance-authority` unless you moved
it, because each one leaves a small file there for the daemon to answer.

### Running it with your agent

`variance serve` runs the daemon while an agent is connected to it, and stops it
with the connection. [Add `variance serve` to your agent's MCP servers](agent-workspace-api.md#add-the-mcp-server),
with or without a `variance.config.json`. `variance-authority-help` runs no daemon. If your config renders
and there is no report to read yet, `variance serve` does not start, and neither does the daemon. With several agents in one checkout, one
connection runs it, and when that one closes another takes over. None is started
in CI, with `--just-answer`, or in a folder outside a git checkout.
Start the server at the repository root: it keeps the index of the folder it
starts in, and test runs ask the daemon of the root what changed.

It pays where looking through the checkout is slow. In a repository of any size
it also pays where agents use `variance ask` right after an edit, since without a
daemon the answer may miss that edit. After one edit, a test run learns which files
changed in:

| Files in the repository | Looking through the checkout | Asking the daemon |
|---|---|---|
| 134,816 | 1,030 ms | 102 ms |
| 100,084 | 290 ms | 94 ms |
| 3,084 | 10 ms | 38 ms |

A small repository finds its changed files faster alone. To turn the daemon off,
set `daemon` in the `variance.config.json` at the repository root and reconnect
the agent. [`variance init`](cli-reference.md#2-add-varianceconfigjson) writes that file if you have none:

```json
{ "daemon": false }
```

Then a daemon runs only where somebody types `variance daemon`.

The system may refuse to report file changes to a server that runs inside an
agent's sandbox. The server then says on stderr that no daemon runs, and answers
without one. Claude Code [starts its servers outside
it](https://code.claude.com/docs/en/sandboxing), so there the sandbox is not in the way.

### How it behaves

- **Where changes come from.** [Watchman](performance.md#a-watchman-that-already-watches-the-checkout),
  if it already watches the checkout, and otherwise the operating system's own file events.
  Of the files git ignores, only installed packages cause an update: a change
  in `node_modules`, outside folders there whose name starts with a dot, or in a
  package linked from a folder git ignores. A test run that
  records which code each test ran causes none either, so `variance ask orient`
  may show the calls of the run before it until a file changes. When the system
  drops events, everything counts as changed. A checkout the system cannot
  watch, such as one with more folders than Linux allows watches, costs an update
  at every question, and the daemon says so; let Watchman watch a checkout that
  large. An edit reached through a symbolic link that leaves the
  checkout is not heard. A test run is still told of an edit to a tracked file
  that the system sent no event for. A new file it sent none for is found within
  ten minutes, when the daemon next has Git list the whole checkout.
- **Many changes at once.** One update runs at a time, and it covers everything
  that changed before it started. After an update the daemon rests for nine times
  as long as the update took, and it waits while git holds a lock. A question
  or a test run waits for neither the rest nor the lock.
- **When it cannot help.** A question stops waiting when the daemon dies, when
  the update fails, or after 30 seconds. It then answers from the last published
  index and says why on stderr. A test run waits 2 seconds for the changed files
  and up to 30 for the index, and then looks through the checkout itself.
- **With no daemon.** Run `variance index` after an edit and before a question:
  the question answers at once from the last published index, which may miss the
  edit. A test run needs nothing: it looks through the checkout itself.

## Publishing it

One command writes the index:

```bash
variance index
```

It scans the whole checkout, reuses the record of every file whose bytes are
unchanged, and appends what changed as a new layer. It prints a line for the index and one for
the code map, one per test suite for its journeys, two for what
`variance ask` answers from, and on Unix, under a
[Watchman watch](performance.md#a-watchman-that-already-watches-the-checkout), one for what
`variance ask grep` skips:

```text
source index updated: 2215 files, 0 read again, at <cache>/test-selection/<digest>/source-index.bin
code map: 71 packages in 16 areas, 2 deep, over 8 dependency layers
journeys, suite unit: 5718 cases walked; a caller is placed for 216327 of the 253543 functions the cases entered, counted once per case that entered each (85%); 8895 distinct calls, 204 distinct package flows; 2 import specifiers the index did not resolve were resolved by the walk
dependency lexicon: 213 workspace-dependency pairs, 309 public entrypoints, 213 reused, 167 unavailable, at <cache>/test-selection/<digest>/dependency-lexicon.bin
questions: published at <cache>/test-selection/<digest>/source-index.bin.help.bin
grep index: prepared, 2215 of 2215 files signed; live changes are read directly
```

- **The index.** How many files it holds, how many it read again, and where it
  is.
- **The code map.** The map `variance ask orient` prints, built from the index
  and written beside it as `source-index.bin.map`. The kept map stands while
  the index's content and the manifests stand, git answers each listing
  question its fold asked as it did, and every file its fold read outside the
  index, such as a tsconfig or a git attributes file, still holds what it held. An update that rewrote only the index's
  metadata, such as a compaction or a file touched without a change, keeps the
  map and binds it to the new index. So does an update whose changed files
  hold the same lines and the same imports as before. Any other edit to files
  the map already counts, a file added to a package or deleted from one, a
  package added, deleted or renamed, and any other `package.json` change,
  updates the map from what moved: only those files, the files that import
  one that came or went, and the files under a package that came or went or
  that request its name, are read again, only the packages they sit in are
  derived again, the steps over the
  whole package graph run only when a package's sums or its declared
  dependencies moved, and a `package.json` field the map does not read, or
  a workspace glob, rewrites only the small files that name what the map was
  folded from. The map is one file, so a page that changed, or a package's
  closure, rewrites it whole. The line then says how much, as `updated from
  what moved: packages derived again: 1, pages changed: 0, files rewritten:
  map, state, basis, head`. A git attributes file
  that changed, git starting or stopping listing a file the index holds, and
  an index whose working layer was folded into its base, and an added file
  git did not say whether it marks generated, fold the map again, and the
  line says which, as `folded whole, because a .gitattributes moved`. So does
  a setting git reads attributes under, such as `core.ignoreCase`, named as
  `folded whole, because core.ignorecase is not the one the last fold read`,
  and so does a file the last fold read that git does not list, such as a
  config git ignores, which the line names. A git configuration rewritten
  with no such setting changed keeps the map. With nothing to fold, the line
  prints why, as `code map: none, because no manifest names a package`, and the
  index is still published.
- **The journeys, one line per test suite, or one `journeys:` line with none
  declared.** Each case of the suite's latest recording is a
  [journey](across-dimensions.md#what-crosses-the-fence), one execution of one
  test, walked over the static call graph through the functions it ran and
  written beside the index as `source-index.bin.<suite>.journeys`.
  `variance ask orient --files` reads it for a file's callers, its callees and
  the [package flows](orientation.md#choose-the-entrance-from-what-you-have)
  its tests take. Unchanged inputs keep the journeys that are there. A suite
  with no recording prints `not prepared: nothing is recorded at <path>`. A
  recording made at a commit this checkout cannot read, such as one a shallow
  clone stops short of, prints `not prepared:` with git's reason, and
  `variance index` exits `2` once every line is printed; on a workstation,
  where the journeys are made in the background, that exit and the line are in
  their log. Fetch the commit the line names, or deepen the clone, and run it
  again. The line ends with what the walk resolved that the index did not,
  and anything it could not read as the recording ran it, such as a runner
  config that did not load.
- **The [dependency lexicon](lexicon.md) and questions lines.** What `variance ask` answers from: the third-party dependencies the checkout declares, and the
  value `ask search` and the other source questions read without scanning.
  Either one prints `not prepared` or `not published`, with the reason, when it
  could not be written, and `variance index --wait` exits `2` once every line is
  printed; without `--wait` they are written in the background, after the exit. With the index's content, the manifests, the READMEs
  and the other files they were read from unchanged, the questions published
  last are kept, and their line prints `questions: kept at <time>` with the
  reason. Kept over an index that was written again with the same content,
  they write only the small record of which index they answer for: the
  questions themselves, every export of the repository, stay the file they
  were. After an edit, only the files that changed since the source index was
  last written whole, and the packages that reach them or that they use, are
  read again. What they hold now is written as a layer over the questions,
  which stay the file they were too, and `variance ask` reads the two as one.
  The questions are read and published whole again when the layer has grown to
  a tenth of them, when the index was itself written whole, when a package's
  manifest changed in its name or in what it lets others import, when a package
  was added, removed or moved, when two packages share a name, and when the
  questions, or the record of what was read through what, cannot be read; the
  line then ends with the reason, as `(read whole: …)`. The dependencies are kept the same way, and a manifest edit that
  changes no workspace's name or declared dependencies keeps them too, unless
  an installed entry or a resolution read it, a failed one included: a
  dependency's, one of its subpaths' or an imported specifier's. A
  `node_modules` keeps them while the same packages are installed under the
  same names: a name there that begins with `.`, such as a tool's `.cache`,
  is no package, and a
  `node_modules` holding no package counts as none at all. A kept
  line says so, as `dependency lexicon: kept: …`, and names the manifests whose
  edit it took in: `dependency lexicon: kept, 1 edited manifest stamped again: …`.
  Where the dependencies cannot be kept, `variance index` resolves again the
  dependencies, and reads again the entry points, whose last answer came from a
  file or a directory that changed. A package installed or removed changes its
  `node_modules` directory, so every dependency looked up through that directory
  is resolved again. Some are resolved every time: a dependency linked to a
  directory of the checkout, one that was not found, and one that the tsconfig's
  `paths` or `baseUrl` may answer. An entry point imported under two names is
  read again too. The `dependency lexicon:` line counts the
  entry points whose last answer it kept, as `2029 reused`. When the project's
  tsconfig, or a file it extends, changed, every dependency is resolved and every
  entry point is read again.
- **The grep index, on Unix.** Where a Watchman server already watches the
  checkout and has caught up, a last line follows a questions line that
  published or kept them: `grep index: prepared, <n> of <m> files signed; live
  changes are read directly`. Of the `<m>` files the questions are drawn from,
  the index's files and the files they import, `<n>` carry a signature, the
  three-letter runs of their
  [folded](agent-workspace-api.md#a-name-you-half-remember) lines, dated by the
  watch's clock. The first run under a watch signs every file Watchman lists,
  taking the signature kept beside a file's parse where git's index records the
  file unchanged at its blob's length, and reading the rest; later runs sign only
  what moved. The line says `kept` where the index holds the same files under the
  same watch and server and none of them changed since. A file added to or
  removed from those the questions are drawn from, or renamed, a new watch, or a
  server that restarted signs every file again. The line is not printed without a
  watch, when the questions were not published, when `variance index` runs below
  the checkout's root, when the index is [shared](sharing.md#configuring-one) as
  `sourceIndex`, or, for now, when Watchman does not answer in time or preparing
  the index fails otherwise.

On your machine the command returns once the index is written. The code map,
the journeys and the lines after them are made by a process it starts for them,
and the index line is followed by one naming that process and the file its lines
go to:

```text
follow-ups: nothing has failed; process 48213 is still making the code map, the journeys, the dependency lexicon and the questions. The next variance command that reads them waits for it, and exits 2 with the reason if one of them could not be made. Its lines are written to <cache>/test-selection/<digest>/source-index.bin.follow-ups.log
```

The next `variance` command you run that reads any of them waits for that
process, and prints on stderr that it is waiting, so no answer is made from a
map older than the index. `variance select` reads none of them: it waits only
while the process brings the index up to date and folds its working layer into
its base, the two things the process does before it starts on the follow-ups. A process that ended before it finished is not
waited on: the next command that reads what it left makes it and prints the
lines. `variance index
--wait` waits for that process before it returns, and prints its lines, which
is what it always does in CI: a step's log is where its lines are read, and
nothing may outlive the step that saves the cache. The follow-ups are made in a
process of their own either way, so their memory never adds to the index's.

A job that only selects or orders tests reads the index and nothing else, so it
can write the index and stop:

```bash
variance index --fast-index
```

It prints the index's line, starts no process and makes no code map, journeys,
dependency lexicon, questions or grep index. It also leaves the working layer
unfolded, which the next plain `variance index` folds.

| What runs next | Command |
|---|---|
| a test runner's selection or order, `variance select`, `reach`, `covering` or `shards` | `variance index --fast-index` |
| anything else, such as `variance ask`, `layers`, `restrictions`, `view` or the MCP server | `variance index` |

Nothing is lost by starting with the short one: a later `variance index` makes
the rest from the index already there. Until then a command that needs one names
`variance index`. Where an earlier run had made them, `variance ask` answers from
those and says they may miss later changes, while `variance layers`
and a `maxLayer` or `maxTier` rule exit `2` rather than judge older imports.

The checkouts of one repository, its primary checkout and its worktrees, index
one at a time. The update and the follow-ups each use every core, so two
checkouts indexing at once would each take longer than they do one after the
other. The second waits for the first and prints that on stderr:

```text
waiting for process 48213, which is indexing /home/you/other-checkout: an index uses every core, so checkouts of one repository take turns
```

The turn is a lock the operating system holds for the process, so a process
that crashes lets it go. It is a file in the primary checkout's [cache](cache.md),
and a worktree takes its turn there though it has a cache of its own. A worktree
of a bare repository, or of one made with `--separate-git-dir`, has no primary
checkout variance can find, so it waits for no other checkout. Two repositories
index at once, even when they share a cache: that is slower, not wrong. For the
same reason a file system that refuses the lock does not stop the index, as when
a worktree cannot write its primary checkout's cache. It runs, and prints why
on stdout after the index's own line:

```text
no index turn at <path>: <reason>, so this index may run beside another of this repository
```

When the file system refuses the index itself, the command prints
`source index not written: <reason>, at <path>` and exits `2`. Every reader of
the index would otherwise answer from the one already there, so nothing after
it runs.

These commands read what `variance index` published, and do not scan:

```bash
variance covering --since origin/main
variance ask symbol --name Price
```

Each one reads the index as it was last published. Run `variance index` after
the checkout changes and before them — in CI, as its own step after the cache
restore.

`variance reach --since <ref>`, `variance select --since <ref>`, a runner's
selection through it, and `variance run --since <ref>` with `source.relations`
on skip work on what the index says, so each first brings it up to the checkout. With `source.relations`
off, `run` updates the index only when it has to read it: a package moved, the
record holds nothing about a changed file, or a change adds or removes an
import. For an import, a run with no current index observes every subject that
loaded the file.

An index that cannot be updated may lack the import a change arrives through.
Each command prints the reason:

- `variance run --since` observes every subject. With `source.relations` off,
  only the record stops skipping: a subject the baselines rule out is still
  skipped.
- `variance reach` walks the index as it stands. A changed file that adds or
  removes an import reaches all its importers.
- `variance select` selects with the index as it stands. A changed file that
  neither the record nor the index holds selects no test file, and is named.
- A leg runs every selected test file, since a hop is an import the checkout
  holds now.

`variance run --against <ref>` without `--since` needs only `source.dirs`, and
brings the index up to the checkout first whatever `source.relations` says. When
the index cannot be updated, the report names no component as reached, and gives
the reason instead.

When a reader finds no index, or one it can read only up to a bad segment, the
answer depends on where it runs. In CI it exits with an error that names
`variance index` as the step the pipeline lacks, because building the index
there would hide a cache that never arrived. Add the step, or fix the restore.
`variance select` is the exception: it builds the index it lacks, in CI too, so
a selection needs no earlier step.
Anywhere else it updates the index once, prints that in one line on stderr, and
reads it. CI is decided from the runner's own environment variables, the same
way Jest decides it.

A source question that names a start point in the tree opens the same index as
a cache. It scans, reuses what is unchanged, and saves what it learned before it
exits:

```bash
variance ask "<question>" --from src/billing/
variance ask "<question>" --to src/lib/precision.ts
```

### Reading files from the working tree

```bash
variance index --no-git
```

By default the scan reads file contents out of Git's object store whenever it
reads 160 or more files at once. `--no-git` reads every file from the working
tree instead. Git still lists the files and names each file's blob, so the index
is the same one: a later `variance index` without the flag reads nothing again.
Use it where the object store is expensive or unsafe to open, such as a partial
clone or a store on a network filesystem. `select` and `reach` take the same
flag, and it applies to the update they make on a workstation when nothing is
published.

### Naming what changed

When an editor, watcher or orchestrator already has the exact changed paths,
write them one per line and hand the file to a source question:

```bash
variance ask search --query button --from src/issue-view.tsx --changed-file /tmp/changed-paths
```

The paths are relative to the scan root. The file asks for a new generation
now, whatever the age of the last; an empty file says nothing changed and keeps
the generation as it stands. A list does not narrow the read: the source index
finds what moved from Git and reads those files again, listed or not.

Declarative loaders can be supplied beside that list as a
[Sense taint table](../packages/sense/README.md):

```bash
variance ask search --query button --from src/issue-view.tsx --taint-file /tmp/loaders.json
```

The JSON object is keyed by scan-root-relative caller file; each `+` array names
the modules that caller loads without an ordinary import. Source-area questions
accept additions only because a subtraction such as a mock is relative to one
file's run and cannot be flattened into one workspace-wide source tree.

From your own tooling, [`@variance-authority/sense`](../packages/sense/README.md)
has the same functions the commands use: `updateSourceIndex` is `variance index`,
`publishedSources` is what a reader calls, and `sourcesWithin` narrows the
published records to the directories one question is about.

## Where it goes

In [your cache](cache.md), in a directory named for a digest of the checkout's
path as seen from the cache directory, with the links in both resolved:

```text
<cache>/test-selection/<digest>/source-index.bin
<cache>/test-selection/<digest>/source-index.bin.segments/
```

`<digest>` is the first 32 hexadecimal characters of the SHA-256 of that path,
which you can compute without running anything:

```bash
printf %s "$(pwd -P)" | shasum -a 256 | cut -c1-32
```

A git worktree keeps its own index under
`test-selection/<primary digest>/.work/<digest>/` in its own cache, where
`<primary digest>` names the checkout it was cut from. Its first `variance
index` starts from the index of another checkout of the repository, its primary
checkout's first, and reads only the files that differ from it, as an update
would, and says which index it started from. The code map, the dependency
lexicon and the questions start from the ones beside that index too, each whole
or not at all, and never over one the worktree holds already: each is then
kept, or updated from what differs, as after an edit, and the line of each says
which. The questions are published again where the files differ, as a
layer over the ones started from when few packages differ. A worktree whose git reads attributes from other files,
such as its own `core.attributesFile` set with `git config --worktree`, makes
its code map as it would with nothing to start from.
A record that holds a parse stands
only where the parse store that checkout fills holds the same parse of the
blob, so a file the other checkout edited without telling git is read again
here. That store is read where this run would find it, and never written, and a file
resolved again here takes its parse from it. The worktree records that store
beside its own, so its later updates and `variance ask grep` read it after their
own, and `ask grep` skips a file its signatures rule out. Checkouts that share
a cache and start from different checkouts each keep theirs. A checkout started
from one that was itself started this way, the primary checkout included, reads
the stores that one started from too. An index that
is damaged, or that another release wrote, starts the same way, unless reading
it crashed the update: then no index is trusted, and every file is read. With
no index in any checkout, the first `variance index` starts from the one CI
published, in a repository that opted in with
[`share.sourceIndex`](sharing.md), and reads only the files that differ from
it. Otherwise it reads every file, and parses only the ones whose parse is not
already in the cache's parse store.
`sourceIndexPath(root)` returns the path for a checkout. Cache the whole
`<cache>` directory and you do not need to compute either.

**The index is two things on disk.** Beside `source-index.bin` is a directory
`source-index.bin.segments/` that contains the data; the file itself is only
the pointer to which segments are current. Copy, restore and move the two
together. The file alone names segments that are not there, and a chain whose
members are missing is rejected whole — a cold scan, not a wrong answer.

To force a cold scan, delete the two and run `variance index`. That is the
whole recovery procedure. In a checkout whose repository has another checkout
with an index, the scan starts from that one instead and reads what differs;
delete each checkout's to read every file. The cache's parse store still answers
for the files it holds, so the scan parses only what the store does not hold. The directory also holds test-selection recordings,
so delete the index and not the directory:

```bash
# <cache> is your cache directory: see cache.md
dir="<cache>/test-selection/$(printf %s "$(pwd -P)" | shasum -a 256 | cut -c1-32)"
rm -rf "$dir/source-index.bin" "$dir/source-index.bin.segments"
variance index
```

## Caching it in CI

Cache the directory the file and its segments sit in, restore it, then run
`variance index` before any command that reads it. Four rules decide whether a restored index is worth anything.

**Restore it to the same absolute path it was written from.** A record holds no
absolute path, but the index's directory is named for a digest of the checkout
path, so an index restored under a different checkout path is not found there:
the run keeps every parse and rebuilds every record. Runners that check out at a fixed workspace path keep both halves;
runners that use a per-job directory keep the parses only.

**Nothing about the branch or the commit belongs in the key for correctness.**
Parses are keyed by the digest of the file bytes they came from, records by that
digest and a digest of the tree's shape, so an index restored from another
branch costs a slower scan and cannot produce a different graph for the tracked
tree. There is nothing to invalidate on merge.

**Vary the key anyway, so the cache is written again.** A cache key that never
changes is saved once and restored forever: every later job restores the index
as it was on the day it was first written and re-scans everything that has
changed since, which looks like a warm cache and costs a cold one. Put the
commit in the key and the stable part in the restore prefix, so each job saves
its own entry and starts from the newest one that exists. `path` is your cache
directory, `node_modules/.cache/variance-authority` unless your repository names another
(see [the cache](cache.md#in-ci)):

```yaml
- uses: actions/cache@v6
  with:
    path: node_modules/.cache/variance-authority
    key: variance-index-${{ runner.os }}-${{ runner.arch }}-${{ github.sha }}
    restore-keys: |
      variance-index-${{ runner.os }}-${{ runner.arch }}-
```

## How large it gets

Measured on public checkouts, as the bytes on disk after a full scan:

| Repository | Files recorded | Index | Per file |
| --- | ---: | ---: | ---: |
| [Kibana](https://github.com/elastic/kibana) at `df0daaddcc`, `src`, `x-pack` and `packages` | 106,219 | 81,539,296 B | 768 B |
| [Material UI](https://github.com/mui/material-ui) at `8f19b1009b`, `packages` and `docs/src` | 25,117 | 10,985,350 B | 437 B |
| [Docusaurus](https://github.com/facebook/docusaurus) | 2,670 | 1,097,060 B | 411 B |
| This repository | 1,236 | 687,539 B | 556 B |

Size the index against the bytes per file record, as a range of 411 to 768 B
rather than a constant. It varies with how many edges and names each file
declares, not with how large the repository is, and size alone does not order
the four: Material UI has twenty times the files of this repository and costs
less per file, while Kibana, the largest, costs the most per file. Kibana has
4.2 times the files of Material UI at 1.76 times the cost per file, and its
index is 7.4 times the size.

A measured 200,000-file synthetic shape occupies 67.3 MB as shared binary
sections against 598 MB as JSON; the difference is names interned once rather
than repeated per row. Every figure here covers the serialized index on disk,
not the memory used to build it.

What it buys in time, on the same Material UI checkout: a first scan with no
index costs 586 ms and the next unchanged run costs 301 ms. On Kibana the same
two runs cost 6,344 ms and 2,117 ms. Of that unchanged run, opening the 81.5 MB
index is 1,275 ms and the scan is 841 ms, each the median of its own three
timings. On Kibana an unchanged run
spends more time opening the index than scanning. These are wall clock on one
Apple M4 Max — 64 GB, macOS 27.0 on arm64, Node v26.7.0 — with a warm filesystem
cache, so they are the fast end of the range: size a CI container above them
rather than against them. Kibana's are the medians of three runs of
[`source-index.mjs`](../packages/sense/scripts/source-index.mjs). [What a source scan costs](performance.md) covers
the rest of the shapes, the machine in full, and what is left underneath a first
scan and an unchanged run.

## What a change costs you

| You change | What survives |
| --- | --- |
| a file's contents | everything except that file's record, and its parse when no path in any branch has ever had those bytes |
| a file added, moved or deleted | every record except those whose specifiers could have been answered from the directory that moved |
| a manifest, a lock file, any `tsconfig*.json` or `jsconfig.json` | everything except that file's own record. The files refactored to use a new mapping are edited, and rebuilt as edits |
| the checkout's absolute path | the parses, for the same reason |
| which directories you scan | everything. Which directories a scan visits decides which records it produces, never what any record contains, so a narrow scan reuses a wide scan's work |

A type request watches its project's `paths` and `baseUrl` candidates. Naming a
project enables the same watches for runtime requests. An automatic runtime
request that reaches the root `paths` lookup watches the directories of its
matching substitutions. Adding a missing target rebuilds the importing record.
Configurations that govern other files contribute no candidates for this one.
When TypeScript configuration resolution is disabled, it contributes none.
[Source index structures](source-structures.md#a-tsconfig-the-scan-cannot-follow)
explains what happens when the resolver cannot read a required configuration.

## Reading it

The index is a private cache, not an interchange format, and no command prints
it: the layout belongs to the version that wrote it, and the reader refuses
anything it does not recognise. To read only the index, call `readPublishedSources`, which returns its state
and the records it could read. To build
it, call [`updateSourceIndex`](source.md), which reads the checkout into the
index, re-reading only the files whose content changed. To fix an index, delete it.

An index another release wrote is named as such rather than as damaged, and
`variance index` rebuilds it. `select`, `review` and the other commands that
read the graph through `publishedSources` rebuild it on your workstation and say
so, and refuse it in CI, naming `variance index` as the step to run first.
When the index is whole, `publishedSources` returns it unchanged. `coverage`,
`covering` and `review` name
the checkout's texts by the index, so on your workstation they bring it up to
the checkout first; when that update fails, they say why on stderr and count
what ran as over a text not known.
`readPublishedSources` rebuilds nothing: it returns the index with
`state: 'other-version'` and the version that wrote it in `written`.
`ask orient --files` refuses it, naming both versions and `variance index`.

`updateSourceIndex` holds the parse cache and the record cache open together
while it reads, and saves them once. Point reads query segments newest to oldest and stop at the
first value or tombstone; iteration materializes them oldest to newest. `save`
keeps only the rows the scan used or wrote, compares them with what is
committed, and writes the smallest segment that connects the two. A save
rewrites one working layer over the base and never the base itself, so a run
that changed nothing writes nothing. `variance index` folds the working layer
back into a single segment before work, once it has grown to a tenth of the
base, and the segments it replaces are removed after the new pointer is in
place. A write that fails leaves scanning correct
and preserves the previous pointer when one exists.

## The bytes

For reimplementers, and only of the version that wrote the file in front of you.

`source-index.bin` is an atomic pointer: an eight-byte magic, a 32-bit
little-endian length, and a UTF-8 JSON manifest naming the committed segments
oldest to newest, each by content digest and byte length. The digest names the
segment's file and is computed once, by the writer. Readers load each named
segment and check that it is there at its length, and keep the chain up to the
first that is missing or of another length. A missing or incompatible chain is
an empty cache and causes a normal scan.

Each segment is a 32-bit little-endian header length, a padded UTF-8 JSON
section table, and the sections themselves, each starting on an eight-byte
boundary. The schema is columnar: one dictionary that interns every string in
that segment once, and integer columns over it — one row per parse, per
record, and per child object such as an import request or an edge, with offset
columns connecting a parent row to the range of children it owns. Sections are
one or four bytes wide. Optional lists add a separate one-byte column, because
an offset range cannot distinguish a fact that is absent from a list that is
known to be empty.

Rows are sorted and the dictionary is sorted, so two logically equal segments
encode to equal bytes. The reader checks a segment whole when
it opens it, before any row is read: it rejects duplicate section names,
overlapping or out-of-bounds sections, invalid widths, unaligned offsets,
malformed column lengths, a text heap that is not UTF-8, a dictionary out of
code-unit order, keys that do not ascend, a key the segment both puts and deletes, a package column that names
anything but a package, and any row that names a string, a text or a request the segment does
not hold. A segment it rejects ends the chain there: the index is damaged, and
`variance index` rebuilds it.

### Byte order

Every number in the file is little-endian: the length prefixes above and every
four-byte data column alike, written with Rust's `to_le_bytes` and read with
`from_le_bytes`. An index reads the same on any host, whatever order that
host's own words take.

---

**Further:** [`source-structures.md`](source-structures.md) for the structures
behind these sections, their keys, lookups and costs ·
[`source.md`](source.md) for what the scan reads and where it stops ·
[`performance.md`](performance.md) for what a run costs with this index and
without it.
