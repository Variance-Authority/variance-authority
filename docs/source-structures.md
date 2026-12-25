# Source index structures

Set `source: { relations: true }` in your config and `variance run --since <ref>`
stops running the whole suite for every edit. It walks from the files the diff
touched to the components that rest on them, and prints the chain it walked:

> `Button` is affected because `src/tokens.css` → `src/button.css` → `src/Button.tsx`

Without that walk, a changed file that declares no component could have affected
anything, so it affects everything — which is every token file, every theme,
every shared hook.

The **index** caches each file's outgoing dependencies. A run updates the
records affected by a change and builds its relations graph from those records.
This page is the reference for that index — what a
change to your tree rebuilds, the three configurations that stop it reusing
anything, what each structure stores and is keyed on, and what a lookup, insert
and save cost.

## Scale

Every figure on this page was measured on one of two checkouts this project did
not write. [Material UI](https://github.com/mui/material-ui) at `8f19b1009b` is
41,171 tracked paths, 24,519 of them modules, 24.9 MB of source, and
[what a source scan costs](performance.md) is measured on it too. A cold scan of
it rebuilds 24,908 records. [Kibana](https://github.com/elastic/kibana) at
`df0daaddcc` is 125,804 tracked paths. The scan reads three of its directories,
`src`, `x-pack` and `packages`, which hold 105,900 modules and 465.2 MB of
source, and a cold scan of them rebuilds 106,215 records. Every Kibana timing on
this page is the median of three runs on an M4 Max, and both Kibana tables come
from [`source-index.mjs`](../packages/sense/scripts/source-index.mjs).

| That tree is | Checkout | Total | Records rebuilt | Files opened |
| --- | --- | --- | --- | --- |
| new — no index at all | Material UI | 586 ms | 24,908 | 78 |
| | Kibana | 6,344 ms | 106,215 | 265 |
| unchanged since the last run | Material UI | 301 ms | 1 | 0 |
| | Kibana | 2,117 ms | 0 | 0 |
| four files edited | Material UI | 320 ms | 5 | 4 |
| | Kibana | 2,355 ms | 4 | 4 |
| one file added | Material UI | 362 ms | 105 | 104 |
| | Kibana | 2,468 ms | 111 | 111 |

The first row happens once per machine. The rest is what you pay per run.

Files opened does not count every file a scan reads. A scan with ten thousand
or more records to rebuild reads, parses and resolves them in a single native
call, and the column counts only the files read outside it, so Kibana's cold
row shows a few hundred files, not a hundred thousand.

The index lives in [your cache](cache.md), in a directory named for a digest of
the checkout path:

```text
<cache>/test-selection/<checkout>/source-index.bin
```

Deleting the index and its `source-index.bin.segments/` directory in every
checkout of the repository, then running `variance index`, is how you force the
first row deliberately. A git worktree has a directory of its own there, so it
gets an index of its own. Its first update, like an update of an index that is
damaged or another release wrote, starts from another checkout's index and reads
only the files that differ from it. With no index in any checkout, it reads
every file and parses only the ones the cache's parse store, shared by the
checkouts, does not hold.

## What a change rebuilds

| You change | What is rebuilt |
| --- | --- |
| the contents of a file | that one file's record, and its parse if those exact bytes have never appeared at another path in any branch |
| a file added, moved or deleted | only the records whose imports could have been answered from the affected directory. For one added file that is 105 of Material UI's 24,908, and 111 of Kibana's 106,215 |
| `package.json`, `jsconfig.json`, `deno.json`, `pnpm-workspace.yaml`, any lock file, or any `tsconfig*.json` | no other file's record. A configuration edit reaches other files through the edits that come with it: a new `paths` entry or `exports` subpath arrives with the files refactored to import through it, a moved target is a moved file, a new package is new files imported by edited files, and a dependency bump moves no answer in your workspace. Editing a mapping alone, to redirect code nobody edited, is not followed until that code is edited |
| `source.dirs` — the directories scanned | nothing. Which directories a scan visits decides which records it produces, never what any record contains, so a narrow scan reuses a wide scan's work and neither invalidates the other |

Two more, neither of them yours to change: upgrading to a release that changes
what a record includes rebuilds the index once, unless the share sets
[`sourceIndex`](sharing.md#configuring-one): then the checkout fetches the index
CI published beside the mainline's record and reads only the files that differ
from it. A type-only import is not a
rebuild trigger for anything downstream — see [edge kinds](#can-you-choose-the-edge-kinds).

How many records one added file rebuilds depends on the directory it lands in.
Over the directories that some record's imports could be answered from, the
count in Material UI is 7 at the median, 36 at the 90th percentile and 242 at
the 99th, and 21,500 for the widest, `packages/mui-icons-material/lib/utils`. In
Kibana it is 5, 29 and 261, and 37,126 — 35% of the index — for
`src/platform/packages/shared`. A record that imports a package through a
`paths` pattern could have been answered from the directory the pattern points
into, and 222 of Kibana's `paths` patterns name a package that sits directly in
that one.

## Three ways the index silently stops working

Each of these leaves the tool running and answering. What you see is a run that
is slower than it should be, a selection wider than it should be, or tests that
are not selected at all, and the config is the cause.

### A `tsconfig` the scan cannot follow

A type request watches the directories its TypeScript project maps through
`paths` and `baseUrl`, including mappings inherited through `extends`.
Naming a project in `typescript.tsconfig` enables those watches for runtime
requests. In automatic mode, a runtime request that reaches the root `paths`
lookup watches the directories of its matching substitutions. A missing target
still contributes its candidate
directory, so creating it invalidates the importer's record. Configurations
that govern unrelated files contribute nothing to that record.

The scan opens a base only where Git lists it. A base that an install puts under
`node_modules`, that a build generates, or that a link reaches outside the
checkout adds nothing: the project's own `paths` and its other bases still
apply, in the order `extends` names them. What only that base declares is not
taken, so an import through its `paths` stays unresolved. A `paths` target
written without a leading `./` starts from `baseUrl`. When only such a base
could set the `baseUrl`, the target and those listed after it are not tried. A
`./` target is then read from the config's own directory, so where the base does
set a `baseUrl` it may name a different file. Set `baseUrl` in the project's own
`tsconfig`.

A configuration that does not parse, that extends itself through a chain, or
that extends a base that does not parse gives the scan no aliases for the files
it governs. An import that only it would map may therefore have no directory to
watch for its intended target, and adding that target alone cannot refresh the
record. Fix the configuration, then edit the importing file or rebuild the
index: delete the index and run `variance index`, as [Source
index](source-index.md) says. Configuration edits alone rebuild only the
configuration file's own record.

Kibana keeps its base in a workspace package: 1,527 of its 1,534 `tsconfig`
files extend `@kbn/tsconfig-base/tsconfig.json`, whose link leads back to
`packages/kbn-tsconfig/base`, and through it they inherit the 3,004 `paths`
patterns of the root `tsconfig.base.json`. One file added to Kibana rebuilds 111
records, in [the table above](#scale).

### A workspace dependency that resolves through `dist`

`@scope/other` normally resolves, through the workspace's member list, into
that package's `dist`. When the package's `tsconfig` names both `outDir` and
`rootDir` and emits code, the scan reads that target as the source file it is
emitted from, whether or not `dist` exists. Otherwise the scan never descends
into `dist`, so the edge is dropped — and a change in one package then reaches nothing in
another. The dependent package's tests are not selected, and nothing reports it,
because from the graph's side there was never an edge to miss.

The edge is ordinary when resolution lands in source instead. Any one of these
is enough, per depended-on package:

- a `tsconfig` that builds `src` into `dist`, names both `rootDir` and
  `outDir`, and sets neither `noEmit` nor `emitDeclarationOnly`;
- a `source` export condition in its `package.json` pointing at `src`;
- a `main` naming a `.ts` file;
- importing a subpath that names a file in the package's `src` directly;
- a `paths` mapping to source in the project the harness uses, named in
  [`typescript.tsconfig`](source.md#resolution).

In automatic mode a matching root `paths` entry can supply the source file
when the package lookup itself misses. A `dist` file Git does not list is not
there, so the lookup misses whether or not the package was built.

Failing that, seed the selection from a monorepo tool instead: `source.changes`
takes `nx` or `turbo`, whose affected-project answer crosses the package
boundary the file graph cannot. See [what the scan reads](source.md).

### A file the scan cannot read

A file whose own imports cannot be enumerated — a dynamic `import('./' + name)`,
a `require` whose argument is not a literal, a parse that did not finish, a file
that could not be opened — gets a record with the reason and every edge that could be read. The walk uses
those edges and nothing more. The edge it could not read is answered by the
[execution record](execution-record.md): a module that loads under a test is
in that test's record, whatever expression named it.

This one is not silent either: the record keeps the reason, so the scan can
list which files hide an edge.

## Notation

Throughout, `n` is the number of files a scan visits, `m` the number of resolved
edges between them, `d` the number of files whose bytes differ from the last
scan, `s` the number of segments in the persisted chain, `k` the number of
directories, and `r` the number of rows in a persisted generation.

A **record** is everything resolving one file produced: its path, the digest it
was read from, its outgoing edges with their kinds, the names it declares, the
specifiers that resolved nowhere, and — when its edges could not be enumerated —
the reason. A **generation** is the index as written to disk, as an ordered chain
of immutable **segments** behind one manifest.

## The structures at a glance

| Structure | Primary key | Value | Lives |
|---|---|---|---|
| digest map | repository-relative path | content digest, `git:<sha>` or `v1:<hash>` | in memory, per scan |
| parse cache | content digest, and the parse settings the name selects | requests, exports, declared names, and why the request list may be short | in memory, persisted |
| record cache | repository-relative path | one record | in memory, persisted |
| config digest | none, one per generation | digest of the resolver options the caller chose | every segment; read from the newest |
| directory map | repository-relative directory, and a directory with a stem | digest of its entry names, or of those sharing the stem | every segment |
| witness list | repository-relative path | the names, and the directories read whole, one record's specifiers could have been answered from | beside each record row |
| immutable log | segment position, oldest to newest | one encoded layer of both maps | the manifest plus its segment directory |
| relations graph | node id, an integer | typed adjacency in both directions | in memory, per run |

The first three are what the scan reads and writes. The log is how they survive a
process. The graph is what a run derives from the records and never persists.

## The digest map

One content digest per tracked path and per unignored untracked path Git lists.
The native reader uses git-oxide to read tracked paths and blob ids from Git's
index, then compares local changes against that same loaded index. A sparse
index is expanded by `git ls-files --stage`. Working bytes are hashed for
changed paths, untracked files and symbolic-link targets.

Git answers the comparison with `status --porcelain=v1 -z` when the repository
uses a filesystem monitor, an untracked cache, a sparse checkout, a submodule or
an `assume-unchanged` index entry. With an untracked cache and a configured
untracked mode of `normal` or `all`, status uses that mode and no pathspec, even
when the scan root is below the checkout root. Otherwise it uses
`--untracked-files=normal` at the checkout root and
`--untracked-files=all -- .` below it. Directories status reports whole are
expanded with `git ls-files --others --exclude-standard`.

Changed files are re-hashed in one `git hash-object --stdin-paths` call. Deleted
and renamed-away paths are dropped. An ignored untracked path, a path that is not a file,
or one whose hash call fails gets no entry; the scan hashes any file among them
itself when reading it.

**Key.** The repository-relative path, forward-slashed.

**Lookup.** One map read, O(1).

**Cost to build.** O(n) to read the index and compare the working tree, and O(d)
to hash changed files. Watchman can reuse a listing or limit the comparison to
reported changes. Outside a Git checkout, or when Git cannot answer, the scan
reads and hashes files itself.

**Trace.** A digest starting with `git:` is the blob's own object name, so
`git cat-file -p <sha>` prints the exact bytes that were scanned. A `v1:` digest
is the scan's own hash of the bytes on disk at the time.

## The parse cache

Everything reading one file produced that does not depend on where the file sits:
its requests, each with its bindings; its exports; the component names it
declares; and, when the request list is not the whole set, the reason.

**Key.** The content digest, joined with the two things about the file's name
that change what its bytes mean: every extension the basename has, which
picks the parser's dialect and decides whether the file is read as a stylesheet,
and whether the name marks it as one whose declarations are not components — a
`.test.ts` is not indexed. Nothing else about the path is in the key, so
`src/Button.tsx` and `legacy/Button.tsx` with one content share one entry.
Two files with one key had one content read one way, on any machine and in any
branch, so an entry is never invalidated; it is dropped when a scan neither reads
nor writes it.

The key is computed once per file in the repository on every run, including runs
that open nothing, so its parts are joined rather than hashed. On the 41,171-path
tree above, hashing 24,908 of them would cost 17 ms of a warm run that takes 344.
On Kibana, hashing every key would cost 46.7 ms of the 2,117 ms warm run in the
table above, and joining them costs 1.9 ms.

**What is not in it.** Resolution. Specifiers go in; edges do not.

A bare specifier that resolves outside the repository, or into a directory the
scan never descends into, yields no edge and no reason recorded: the record lists
it as unresolved and stays whole, since an uninstalled package lies outside the
diff. A relative specifier that lands there is a hole, and the record records a
reason — which is the file described above, whose other edges the walk still
uses.

**Lookup.** One map read over the rows this scan has touched, falling back to a
newest-first walk of the persisted layers, O(s) map reads. A hit is copied
forward into the working map, so the next read of the same key is O(1) and the
save at the end of the run records that the row was used.

**Insert.** One map write, O(1).

## The record cache

**Primary key.** The repository-relative path. A record is a fact about a
position in the tree, not about bytes: the same bytes at another path resolve
differently.

**Reuse condition.** Two more values guard a hit. The record's digest must equal
the digest the scan now has for that path, and the tree shape the record was
built under must still answer for it. Opening the index empties the available
record map when the configuration digest differs, deletes individual records
whose witnesses changed, and returns a record only when its digest
matches.

**The configuration digest.** A digest of one text: a version line, the
`tsconfig` setting as the caller spelled it — `auto`, `off` or the named file's
path — the export conditions and the size limit. No file's contents enter it, so
a configuration file is keyed like any other file, by its own record. Building it
is O(1).

**Directories.** The path set is bucketed into one entry-name set per directory
and each sorted set digested, in O(n) over path segments. Each directory's
names are digested again by stem — a name lowercased up to its first `.` — so
`button.ts`, `Button.tsx` and `button.module.css` share one key, and `card.ts`
has its own. Comparing two such maps
is the symmetric difference, O(k), where k counts both kinds of key: one per
directory and one per stem in it.

**Witnesses.** Each record lists what could have answered its specifiers: for
`./x` from `D`, the stem `x` in `D`, a stylesheet's `_x` too, and the stems
`index` and `package` in `D/x` when `D/x` is a directory, a stylesheet's
`_index` too, and, when a `package.json` there sends the lookup further, each
path the resolver tried; for a resolved edge, its own stem and the `package`
stem where it sits, and, on a directory's main file, that directory's stems and
its name in its parent; for an import using project mappings, the same for each
substitution its `paths` and `baseUrl` allow. A file added beside `x.ts` under
another stem moves none of them. A language whose resolver reads a directory
whole — a Java package, a Swift target — witnesses the directory, as a request
naming the repository root does. They
are derived from the request rather than from the answer, because a request that
resolves to nothing is the one that starts resolving when a file appears.
An unreadable project can therefore leave a mapped target out of this list.

**Lookup.** O(s) map reads through the layers and one digest comparison. The
scan checks the record cache before it checks the parse cache, so an unchanged
file under an unchanged shape costs one lookup and no parse.

**Insert.** One map write, when a shape was adopted and the record has a
digest. A record whose file could not be hashed is not stored: it names no bytes,
so nothing could later check it against the disk.

## The scan

A breadth-first walk from the configured directories with a moving-head queue.
Per file it takes the first answer on this ladder:

1. the record cache, by path and digest, when the configuration digest matches;
2. the parse cache, by digest, followed by resolution of each request;
3. a read of the file, a parse, resolution, and a write to both caches.

Every resolved edge whose target is a readable extension is enqueued.

**Cost.** O(n + m) queue work in every case. Read and parse cost is O(d) files
with the caches warm and O(n) cold. The result is sorted by path in code-unit
order, O(n log n), so two scans over one tree produce one byte sequence.

## The immutable log

The persisted generation is an ordered chain of immutable segments behind one
manifest. The manifest is the commit: a segment written without it is
unreachable, and a manifest is published only after every segment it names
exists. Each segment reference gives the segment's content digest and byte
length. The writer computes the digest once, from the bytes it writes, and a
reader checks only that each segment is there at that length: hashing every byte
again was most of what opening the index cost. The chain ends at the first
segment that is missing or of another length, and what follows it is read
again. [The byte layout](source-index.md) is elsewhere.

**Key.** Position in the chain. A segment has no key of its own beyond its
digest-derived file name; its meaning is its place in the order.

**Layers.** Each decoded segment becomes one layer per map, made of the puts and
the deletes that turn the previous state into the next. Parse tombstones are
digests; record tombstones are paths.

**Point read.** Walk newest to oldest and stop at the first put or tombstone that
names the key: O(s) map reads, no copy.

**Iteration.** The first iteration materializes the complete map by applying every
layer oldest to newest, O(total rows across layers); every later iteration reads
the materialized copy.

**Save.** Only the rows this scan read or wrote are kept, so a blob no branch
contains any more falls out of the next generation — the cache does not grow
without bound across branch switches. The delta is computed per map against the
committed state by deep structural equality, O(r) comparisons, and only the delta
is encoded. Nothing is written when the shape is unchanged and every delta is
empty.

**Publish.** The segment is written under a scratch name, synced to disk, and
renamed into the segment directory, which is synced in turn; then a scratch
manifest is written, synced, and renamed over the manifest path. So the manifest
never reaches the disk ahead of a segment it names, after a killed process or a
power loss alike. A failure before the manifest rename unlinks the scratch files
and leaves the previous manifest in place. Cost is O(size of the segment
written), plus one flush to the disk per file.

**Writers.** Every write takes an exclusive lock on a file beside the manifest,
checks that the manifest is still the one the writer read, and publishes under
it. A writer that finds the chain moved writes nothing: a save reports the chain
moved, an update is declined and the next run makes it, and a readying leaves the
chain as the other writer published it.

**Working layer.** The chain is a base and at most one working layer over it. A
save folds the working layer it read and its own delta into the next working
layer, keeping the deletes, because the base beneath still holds what they
delete, and never rewrites the base. So the cost of a save grows with what
changed since the base was written, not with the repository.

**Readying.** `variance index` folds the working layer into the base before work
rather than during it, in the follow-ups it leaves running, once the working
layer's rows, puts and deletes alike, reach a tenth of the base's. The fold writes the complete encoding
as a single segment, points the manifest at it alone, and unlinks the segments
the previous manifest named. It restores generation-wide string interning.

**Cost of a generation.** Encoding sorts parse rows by digest and record rows by
path and builds one code-unit-sorted dictionary, O(r log r). Decoding is
O(bytes), and every offset column is checked for monotonicity on the way in.

## Reading the index

The index is a private cache, not an interchange format, and nothing shipped
prints its contents. There is no dump command and no inspect flag. If you want to
know what is in it, delete it and watch the timings, or ask the questions it was
built to answer:

- `variance ask locate --from <path>` lists what a file rests on, and
  `variance ask locate --to <path>` what rests on it, both at any depth.
  Details in [locate](locate.md).
- `variance run --since <ref>` prints the selection and the chain behind each
  reached component. `variance select` needs no visual configuration; when the
  root config declares suites, it reads the selected suite's settings. It walks
  a changed file with no row — a stylesheet,
  a module the record never measured — to the nearest measured files that
  import it, and a changed file neither the graph nor the record lists keeps no
  test in the run and is named in the answer.
- `variance serve` exposes the same tree over MCP.

One property of the encoding is worth knowing because it shows up in behaviour:
every list is stored with a flag distinguishing *absent* from *empty*. That is
what keeps a file the scan could not read from being indistinguishable from a
file with no imports — the first is named as a file that hides an edge, the
second has nothing to hide.

## The relations graph

Records become nodes and typed relations, and those fold into the structure every
reachability question is asked of. A run rebuilds it from the records in
O(n log n + m log m) for the two sorts and O(n + m) for everything else. It is
never persisted.

**Node id.** An integer index into the name table. Nodes are ordered kind-major
and then by code unit, so every file node precedes every component node and one
kind's ids are contiguous. An id is valid only against the graph it came from.

**Lookup by name.** An interning map read on `<kind>:<name>`, O(1). Name by id is
an array read.

**Edges.** One convention applies everywhere: `A → B` means A depends on B, so a
change in B may affect A. Both directions are materialized as compressed sparse
rows, the reverse built by a counting sort in O(n + m). Rows are sorted and
deduplicated, and a value import and a type import between the same two files
remain two edges.

**Edge kinds.** `imports` (a value import), `reexports` (an import that also
republishes), `dynamic` (`import()` with a literal specifier, and an
`import.meta.glob` written relative to its module, to each file it could load, unless `eager: true` makes them
`imports`), `type` (erased before anything runs), `asset` (a stylesheet's
`@import`, or a `url()` that names a font or an image), `declared-in` (a component to the file that declares it),
`depends-on` (a package to a package its install resolved beneath it), and
`depends` (a module to a file it names in `/// <depends path="…" />`, which it
reads without importing).

Every request from a declaration file is `type`. In an implementation file,
an import or re-export with an inline type name can produce two edges for the
same specifier. The runtime edge points to the implementation. The `type`
edge points to the target the importing file's TypeScript project selects.
`import { type T } from './t'` keeps the runtime request even with no value
bindings because `verbatimModuleSyntax` preserves the load. A statement
written `import type` or `export type` produces only a `type` request.

Because a component points at the file that declares it, one walk against the
arrows from a changed file reaches every importer and every component in one pass.

**Files with unrecorded edges.** A bitmask marks the nodes whose edges could not
all be enumerated, with the reason recorded alongside. No walk reads it; it is
there for whoever reports on the scan.

## Tracing a change through the graph

One walk answers what a diff affected. The seed set is every changed file the
graph has a node for, and nothing else. Changed paths with no node in the graph
are returned as missing rather than as *affects nothing*. That is a refusal the
caller acts on: the selector widens to the whole suite, and the report
prints the refusal where the attribution would have been.

**The walk.** One breadth-first search from every seed at once, against the
arrows, with a visited bitmask and an array recording the node each one was
reached through. O(n + m) whatever the number of seeds.

**The chain.** Following that array from a reached node back to its seed and
reversing it is O(length of the chain). Rendered as names, that is the
`src/tokens.css → src/button.css → src/Button.tsx` line the report prints.

### Can you choose the edge kinds?

No. There is no config key and no flag; the tool picks the set per question, and
the sets are fixed:

| Question | Kinds walked |
| --- | --- |
| what a diff affected — the selection walk | every kind but `type` |
| what a subject's digest folds | every kind but `type` and `depends-on` |
| what a file's neighbourhood is — `variance ask locate` | every kind, `type` included |
| which module imports a file no probe can sit in | `asset` and `depends` |

`type` is out of the first two because a type-only import is erased before
anything runs, so a change behind one reaches no importer and changes no digest.
It is in the third because a reader asking where something lives is asking about
source, and a type a component imports is in its neighbourhood by any reading a
person would recognise. The [execution record](execution-record.md) agrees by
construction: a type-only import runs nothing, so no crossing ever joins the two
files.

**Answering from records alone.** To find what imports a file without building
the graph: scan every record's edges for the path, O(m). Building the graph once
is O(n log n + m log m), and reading one row of the reverse adjacency after that
is O(degree).

## Complexity summary

| Operation | Cost | When it runs |
|---|---|---|
| digest every tracked path | O(n) listing, O(d) hashes | start of every run that reads the index |
| parse lookup by digest | O(s) map reads, O(1) once touched | per file being rebuilt |
| record lookup by path and digest | O(s) map reads, one comparison | per file visited, every run |
| configuration digest | O(1) | start of every run |
| directory map | O(n) segments, O(k log k) digests | start of every run |
| records invalidated by a move | O(k) compare, O(r) witness scan | the first run after a file is added, moved or deleted |
| scan, caches warm | O(n + m) queue, O(d) reads, O(n log n) sort | `variance run`, `variance ask locate`, `variance serve` |
| scan, cold | O(n + m) queue, O(n) reads and parses, O(n log n) sort | the same, with no index or after a configuration change |
| encode one segment | O(r log r) | end of a run that changed something |
| decode one segment | O(bytes) | opening the index |
| save | O(r) diff, one O(r log r) encode, a fold of the working layer, at most one segment written | end of every run that opened the index |
| readying | one complete segment | the follow-ups of `variance index`, once the working layer is a tenth of the base |
| build the graph | O(n log n + m log m) | once per run, in memory |
| node by name, name by id | O(1) | per question asked of the graph |
| what a change affected | O(n + m), any number of seeds | `variance run --since <ref>` or `--against <ref>` |
| why a node was reached | O(length of the chain) | per *affected because* line printed |

**Further:** [`source.md`](source.md) for what the scan reads and where it stops ·
[`source-index.md`](source-index.md) for the section table and byte layout ·
[`selecting.md`](selecting.md) for what a run does with the graph ·
[`performance.md`](performance.md) for what a run costs ·
[`execution-record.md`](execution-record.md) for the structures on the execution
side.
