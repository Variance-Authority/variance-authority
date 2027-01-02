# The execution record

This page is the reference for the file your suite writes when it runs. The
record holds **which parts each test actually covered**, so a changed line can
select from witnessed execution instead of every test a static import graph can
reach. Blocks, the coverage file, and journals make that distinction queryable.

Read on for where the file lands, what to import to read it, what each
structure's primary key is, how a fact traces back to the line or test that
produced it, and what a lookup, merge and append cost.
[`selecting.md`](selecting.md) says what a run does with the answer;
[`source-structures.md`](source-structures.md) covers the static side this page
joins with.

Throughout, `T` is the number of tests the record lists, `M` the number of
modules, `B` the number of blocks in one module, `P` the total number of
preconditions, and `C` the number of crossings, one per test that executed a
block. A precondition on this page is a file a test's answer depends on. The
state a test ran under, such as a feature flag or what a mock returns, is
recorded as a [case precondition](case-preconditions.md), which never selects a
test.

## Where the file is, and what to do with it

Find it with `testCoverageFile(root)`, or with `readableTestCoverage(root)` when
you want the nearest snapshot a worktree can actually read:

```
<cache>/test-selection/<repository-digest>/coverage.bin
```

`<cache>` is [your cache](cache.md).
`<repository-digest>` is a digest of the checkout's path as seen from the cache directory, so two
checkouts never write one another's records. The only files both write are
`.work/index-turn` and `.work/index-turn.holder`, the lock that lets
[one checkout of a repository index at a time](source-index.md) and the file that names its
holder. A worktree writes its own layer under `.work/<workspace-digest>/` in its
own cache, which is inside the worktree at the default location, and reads the
primary checkout's as a fallback, so a worktree cut this morning inherits what
the repository already recorded instead of re-transforming it.

**Do not commit it.** By default [the cache](cache.md) is inside the checkout
under `node_modules/.cache/variance-authority`, which is normally ignored. A
clean install or ignored-file cleanup can remove it. If you set `cacheRoot` to
a path that is not already ignored, add an ignore entry. Or pass `coverageFile`
to a runner integration to put the snapshot at a path you name, typically
inside the repository so CI can upload it as an artifact, and ignore that path. The record carries the run's cases too, so
there is no second file to upload.

One more thing lives under that directory: a run in progress keeps a
`.run-<pid>-<uuid>` directory there until its reporter folds the journals and
removes it. An instrumenting build writes nothing there; what an ordinal means
is cut again from the source file whenever a run is read.

Delete any of it and you pay one full run to write it again. Until then a
selection goes [by imports](selection-safety.md#before-the-first-recorded-run).
A file that is there but cannot be read stops the selection with an error.

### One record for each suite

If your repository runs more than one test suite, declare each one, with its
kind, under `suites` in the `variance.config.json` at the repository root:

```json
{
  "suites": {
    "unit": { "kind": "unit" },
    "stories": { "kind": "visual" },
    "checkout": { "kind": "e2e" }
  }
}
```

The kind is one of `unit`, `integration`, `e2e`, `visual` and `job`, the last for
a build that `variance job` records. Nothing infers it from the runner, because a
Playwright suite can be `e2e` or `visual` and only you know which one you meant.

Each declared suite has its own record, at
`<repository-digest>/suites/<name>/coverage.bin`, with its runs log beside it. Name the suite in the runner integration with the `suite`
option, and `testCoverageFile(root, { suite })` returns its path. A Playwright
run then never replaces what the unit suite recorded, and each record keeps the
commit its own suite last ran at. The [source index](source-index.md)
stays at the top of the directory, because it describes the checkout and not a
run. A worktree seeds each suite's record from the same suite in the primary
checkout, never from another suite's.

Once `suites` is declared, a run stops before it starts when its integration
names no suite among several, names one the file does not declare, or names a suite and a
`coverageFile` together. A repository that declares no suites keeps the one
`coverage.bin` described above.

`variance select`, `variance run --since` and `variance journeys` each answer
for one runner, so each reads one suite's record: the one `--suite <name>`
names, or the only one declared. With more than one declared and no `--suite`,
they stop and list the suites.

`variance covering` asks the other question, which suites ran this code, so it
reads every declared suite's record and answers under each suite's name and
kind, unit suites first. Suites that never loaded the file are named together
after the answers, a suite with no recording yet says so, and a suite whose
record is older than the file says that, with the commit it recorded at. A
suite that loaded the file without instrumenting it names the test files that
loaded it, which are the ones a
change to it selects, and no line. A payment module your unit suite
walked and your visual suite never loaded reads as exactly that. `--suite
<name>` asks one record alone.

## What each host records

Seven hosts write this file, and they write the same structures into it. What
differs is the owner of an observation — the key a crossing joins, which is
whatever that host schedules — and where the bracket goes that separates one
case from the next.

| Host | An observation is owned by | The case bracket wraps |
|---|---|---|
| Vitest | the test file | the asynchronous scope of each case, so cases in flight together stay apart |
| Jest | the test file | the body of every case the runner announces, so a file that imports `it` from `@jest/globals` is bracketed like one that does not |
| Rstest | the test file | `it` and `test` wherever the suite reads them — off the realm, or off the object an import of `@rstest/core` compiles to |
| Playwright | the spec file | the test, which is already the window the driver closes |
| Storybook | the story | the story, which is already the unit the preview shows |
| [A JVM on the JUnit Platform](jvm.md) | the test class's source file | the top-level test class, which the listener closes as the next one starts |
| [Cargo](rust.md) | the `.rs` file the tests are declared in | the test, which runs alone in its own process |
| [pytest](python.md) | the `.py` file the tests are declared in | the test, by its pytest node id |
| [Any other runner](../packages/sense/README.md#record-a-runner-this-package-has-no-seam-for) | the test file it observes | the body it hands to `observer.case` |

None of the Node seams asks you to change a runner option to record cases; the
recorder adds the case index as a section in the same coverage record. A test
file that runs in a page, under Vitest or Rstest browser mode, is recorded per
file only: that run writes no case index and prints a warning.
[Own fewer tests](own-fewer-tests.md#ask-which-tests-cover-a-line) is the
question that reads it.

Two answers are properties of this file rather than of a host, so they read the
same under every host:

- **A run that transformed nothing still records what its tests covered.** When
  every module came from a warm cache, each probe still reports its file and a
  digest of the text it was placed on, and the run cuts that file again from
  the checkout to learn what each region means.
- **An observation that did not finish is dropped from the pool.** It is not
  counted as a miss, so nothing a host retries or interrupts can justify a skip.

The snapshot is not a run history. It stores no pass-or-fail verdict for each
attempt and no sequence connecting a failing local edit to the corrected change
later submitted to continuous integration. A failed file is incomplete evidence
for selection, not a retained failure event.

## Reading the snapshot yourself

No `variance` subcommand dumps the snapshot. The CLI reads it to answer
questions — which tests a change reaches, where two subjects parted — and prints
those answers, never the rows. To see the rows, decode the file in process:

```ts
import { readTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';

const coverage = await readTestCoverage(testCoverageFile(process.cwd()));

for (const module of coverage.modules) {
  for (const block of module.blocks) {
    console.log(module.file, block.kind, block.name, block.path, block.testFiles);
  }
}
```

`readTestCoverage` decodes the whole file into `TestCoverage`, the model the
rest of this page describes: tests with their preconditions, modules with their
blocks, and on each block the test files that crossed it. The model is made of
objects where the file is made of columns, so its heap is many times the file:
about a second and three hundred megabytes for a ten-megabyte record, and four
and a half minutes and over five gigabytes for a 77 MB record of 200,000
modules.

When you want one module's regions rather than the repository's, open the file
instead of decoding it. `openCoverageFile(file)` parses the section index and
hands back a view whose columns decompress only when something in them is asked
for, plus the `close()` that releases the descriptor; `askCoverageFile(file,
ask)` is the same open with that close already written for you. Opening costs a
millisecond and half a megabyte resident, and answering a diff through the view
is single-digit milliseconds.

A region's `blockKind` in that view is a position in `BLOCK_KINDS`. The cases
are a section of their own: `caseSectionsAt(file, ['index']).index` reads it,
and `openSetColumns` opens it as columns — each case's file and how it settled,
and for each region the set of cases that crossed it after its module loaded —
with no string decoded until you ask for it.

## What you can import

These names are the package's published surface. Import them, and the shapes
they return are the ones this page describes.

| Import from | Names |
|---|---|
| `@variance-authority/sense/instrument` | `instrument`, `instrumentationId`, `instrumentModeOf`, `probeRecipe`, `probeRuntime`, `INSTRUMENTATION_ID`, `EVALUATING`; types `Block`, `BlockKind`, `Instrumented`, `InstrumentOptions`, `ModuleId` |
| `@variance-authority/sense/record-location` | `testCoverageFile`, `writeCoverageBytes`, `cacheLayers`, `CACHE_CONFIG`, `repositoryLayers`, `layeredFiles`; types `CacheLayers` |
| `@variance-authority/sense/cache-root` | `cacheRootFor` |
| `@variance-authority/sense/mainline` | `readableTestCoverage`, `seedTestCoverage`, `prepareRecord` |
| `@variance-authority/sense/coverage` | `readTestCoverage`, `writeTestCoverage`, `openCoverageFile`, `askCoverageFile`, `recordedCommit`, `recordMadeAt`; types `CoverageFile`, `TestCoverage`, `CoverageModule`, `CoverageBlock`, `CoverageTest`, `CoveragePrecondition` |
| `@variance-authority/sense/record` | `BLOCK_KINDS`, `openSetColumns`; types `SetColumns`, `TestColumns` |
| `@variance-authority/sense/cases` | `caseSectionsAt`; types `CombinedRecord`, `CombinedShard` |
| `@variance-authority/sense/selection` | `selectTestFiles`, `narrowByExecution` |
| `@variance-authority/sense/landing` | `landedCoverage`, `combineRecords` |
| `@variance-authority/sense/change` | `changedLines` |
| `@variance-authority/sense/execution` | `coveringTests`, `coveringTestsInFile`; types `ExecutionIndex`, `StringTable` |
| `@variance-authority/sense/journal` | `testSelectionProbes`, `testSelectionRule`, `drainExecution`, `recordExecution`, `joinObservations`, `moduleId`, `afterHook`, `EXECUTION_GLOBAL`; types `AfterHook`, `ExecutedModule`, `ExecutionJournal`, `EvaluatingPage`, `HookedPlugin`, `ObservedSubject`, `ProbePlacement`, `TestSelectionProbeOptions`, `TestSelectionRuleOptions` |
| `@variance-authority/sense/journey` | `collectJourneys`, `stitchJourneys`, `mintJourney`, `journeyOf`, `JOURNEY_COOKIE`, `JOURNEY_VARIABLE`, `JOURNEY_HEAD_VARIABLE`; types `JourneyAccount`, `JourneyReport`, `StitchedJourneys` |

Nothing else on this page is importable. Where the sections below describe the
encode, the merge or the lookup, they describe behaviour you can rely on through
those entry points, not functions you can call.

## The structures at a glance

| Structure | Primary key | Identity across runs | Lives |
|---|---|---|---|
| block | `(module path, ordinal)` | `kind`, `name`, `path` | coverage, and the source file it is cut from |
| module | file path | the same | coverage, and the source file it is cut from |
| test | test file path, or a story id | the same | coverage |
| case | test file path and the case's declaration path under it | the runner's id where it hands one over, otherwise the same pair | the case index, with the duration its runner reported |
| precondition | `name` and `digest` together | the same pair | coverage, per test |
| crossing | `(block, test)` | the same pair | coverage |
| worker journal | one test file in one worker | none, folded on read | the run directory |
| page journal | one drain of one page | none, folded on read | the driver's memory |
| journey account | one delivery from one head | none, stitched by journey id | the wire, then the driver's memory |
| journey | one minted id | the id | a cookie, and the driver's map to its subject |

## Blocks

Call `instrument` to parse one module with `oxc`. You get back `Instrumented`:
the transformed `code`, the `sourceDigest` of the exact input, the
`instrumentation` id, and a `blocks` array in ordinal order. Each `Block`
has the ordinal, the kind, the owner ordinal, the digest, the name, the
path, and the start and end offsets in the original source. For a module the
parser cannot read you get `undefined` rather than an empty list, because *not
instrumented* and *no regions* are different facts — check for it.

**Kinds.** `module`, `function`, `branch`, `continuation`, `resume`, `loop`,
`case` and `handler`. In the coverage file the kind byte is that list's index,
so read it against this order. One rule generates the set: a block is a region that control
runs under exactly one condition, one the region around it does not imply.
Running a `try` body follows from running the region around it, so it is no
block; running its `catch` does not, so it is.
Ternaries and the short-circuit operators stay inside the region that encloses
them.

**Ordinal.** The block's position in a pre-order walk of the module, and the
index of its counter in the runtime array. Ordinal `0` is the module root, the
only block without an owner. The ordinal is the key inside one instrumented
version of the module and means nothing across versions: inserting a function
above another renumbers everything after it.

**Owner.** The ordinal of the nearest enclosing block, so `owner`
chains lead every block to the root in at most depth steps. A continuation
owns what follows it, so the owner of the `if` inside a function that first
ran a loop is the loop's continuation, not the function's entry. The chain is
what gives a block its identity when ordinals shift.

**Name.** The declaration name path: the names of the functions and classes
enclosing the region, joined with `/`. A function takes its own identifier; a
method or a property takes its key; a function assigned to a variable takes
the variable; a closure passed as an argument takes `<callee>.arg<i>`; a
function with no name available takes `anon#<i>`, numbered within the
enclosing scope. `Cart/render/anon#0` and `applyTier/reduce.arg0` are names.
The module root's name is the empty string.

**Path.** The structural position inside that declaration. The module root
is `module`; a function's own region, from its parameter list to its end, is
`entry`. Decisions are numbered within the path that contains them:
`if#0/then`, `if#0/else`, `if#0/after`, `switch#1/case#2`,
`switch#1/default`, `try#0/catch`, `try#0/finally`, `for#0/body`,
`while#0/body`, `await#0`. A nested decision extends the path of the region it
sits in, and numbering is local to the containing path, so the first `if`
inside another's `then` arm is `if#0/then/if#0`. Two functions with one name
in one module are told apart by `name`, never by `path`: every function body
is `entry`.

**Digest.** `digestString` of the kind, a `NUL`, and the block's own text with
each child region replaced by a `NUL`-framed `kind:name:path` placeholder. So
the digest changes when the block's own statements change and does not
change when a nested region's body does: the condition of an `if` belongs to
the region around it, and editing the condition changes that region's digest
while editing one arm changes only the arm's. A synthesized region, an `else`
nobody wrote or a `default` nobody wrote, has zero width and digests to its
kind alone.

**Offsets.** `start` and `end` are offsets into the original source. The
record and the coverage file use lines instead, computed through the
bundler's source map when there was a transform before this one, so a diff
hunk lands on the file the author edited.

**Cost.** Cutting a module is one parse and one pass — 0.14 ms a module over
this repository's own source on one Mac, so a build that changed ten files
spends under two milliseconds carving them. The parse, the walk and the digests
run in `sense`'s native addon, and no tree crosses into JavaScript: what comes
back is the instrumented text and one column per block field.

### A worked example

The module below has eight regions. Instrumenting it adds text on existing
lines only; no line is added, so the lines a block covers are the
lines the author wrote.

```js
import { tax } from './tax.js';

export function total(items, premium) {
  let sum = 0;
  for (const item of items) sum += item.price;
  if (premium) return sum * 0.9;
  return sum + tax(sum);
}

export const label = (n) => n > 0 ? `${n} items` : 'empty';
```

The eight blocks, with the owner chain that gives each its identity:

| ordinal | kind | owner | name | path | offsets |
|---:|---|---:|---|---|---|
| 0 | `module` | | `` | `module` | 0–256 |
| 1 | `function` | 0 | `total` | `entry` | 54–194 |
| 2 | `loop` | 1 | `total` | `for#0/body` | 116–134 |
| 3 | `continuation` | 1 | `total` | `for#0/after` | 137–192 |
| 4 | `branch` | 3 | `total` | `if#0/then` | 150–167 |
| 5 | `branch` | 3 | `total` | `if#0/else` | 167–167 |
| 6 | `continuation` | 3 | `total` | `if#0/after` | 170–192 |
| 7 | `function` | 0 | `label` | `entry` | 217–254 |

Block 1 starts at `total`'s parameter list, not at its `{`: a parameter is
evaluated on every call, so an edit to one is charged to the tests that called
the function, not to every test that loaded the module declaring it.

Block 5 is the `else` nobody wrote: zero width, and still a place control
reached. Block 3's text spans from the statement after the loop to the end of
the function, and its digest is computed with blocks 4, 5 and 6 replaced by
their placeholders, so an edit to `return sum * 0.9` changes block 4's digest
and leaves block 3's alone. The loop header `for (const item of items)` is
block 1's text, so editing it changes the function's entry digest.

Ordinals run on through the module: `label` is block 7 because seven blocks
were opened before its body, and a third function would take 8. Both
functions count into one array, the module's, so the file has one counter
array of eight slots, not one per function.

Across test files the ordinals are the join key. Every worker that ran this
module reports hits against the same eight slots, and the fold unions them per
ordinal into the block's `testFiles`. `combineRecords` unions the records of a
sharded run the same way, and refuses two shards that record the module under
two source digests, because their slot 4 would be two places.

### Identity under an edit

An ordinal is a slot in one instrumented version of a module, and it is not
what keeps evidence across an edit. What keeps it is the region's address: the
declaration name path and the structural path inside it, which record where the
region sits in the module's tree rather than where it sits in the module's
text. Laying one record over another (`landedCoverage`) moves a crossing from the previous record onto the
region with the same address, and the digests take no part in that.

So renumbering is not invalidation. Inserting
`const price = (item) => item.price;` after `let sum = 0;` opens
`total/price` at ordinal 2 and moves everything after it up by one — the loop
body to 3, `label` to 8. Inserting a top-level
`export function count(items) { return items.length; }` moves `label` to 8 the
other way. In both the record keeps every crossing it had, because
`total/if#0/then` is still `total/if#0/then`.

A crossing is dropped only when the new text has no region with its address:
a function renamed, a decision deleted, an arm that is now a loop. Even that
rarely retires a test. Arrival nests — a test reached a region by running
every region around it, up to the module — so a test whose function was
deleted still has crossings above it, and a diff at the place that function
was reaches it through them. Only a test that loses every crossing in a module
is demoted to incomplete and selected whole next time.

**A digest that changed keeps the crossing and demotes a test the run did not
observe.** It shows that the region's own text changed, and the tests to run are
the ones recorded against that region — which is the crossing. Reading a digest
as a reason to discard the crossing would throw away the evidence the change is
about to be answered with, and reading the owners' digests too made any edit at
a module's top level retire every crossing in the file. But the re-recorded rows
hold the text the run read, and selection reads a later change from that text,
so the edit between the text a carried test ran over and this one is in no diff
it will read. Each test on such a region that the run did not observe is
demoted to incomplete; a test the run observed was recorded again over the new
text.

| edit, under a run that did not observe the test | crossings kept | the kept test's row |
|---|---|---|
| function added inside `total` | every one | incomplete, if it entered `total` |
| function added at module level | every one | incomplete, if it loaded the module |
| body of one `if` arm edited | every one | incomplete, if it entered that arm |
| `total` renamed | those of the root and `label` | incomplete, if it entered `total` |

**A module the run did not load** stays in the record, and its rows are lines
of the text it had when it was recorded. When that text has since changed, the
regions are read out of the text standing there now and each crossing is
moved onto the region with its address, so the rows are in coordinates the
next diff will be in. A module whose text cannot be read as source has no
table to place them in: it stays as it was, and every test that covered
it is demoted.

**The case index follows the edit, not the address.** The rows keep a crossing
by the region's address because the digests catch a mispair. The case index
holds no digest, so the only evidence it has of what an edit touched is the edit
itself: the `git diff -U0` hunks between the text it was cut from and the text
you recorded. A region the hunks leave alone keeps its cases, at the lines the
hunks place it. A region they touch takes the cases of the region with its
address, and the module and every region around an edited one are touched with
it. Those cases keep their crossing where the edit runs nothing differently in
the region: at every region under an edit the selector reads as changing nothing
that runs, and at the module's top level under an edit that changed only
function bodies. Everywhere else they ran another text there, so the index keeps
them as the region's `overwritten` cases: selection runs them for a change to
the region, and `covering` says which case ran it is not known, never that no
case did. A region the edit wrote has no recorded cases of its own and takes
those of the region around it, by the same rule. Two regions that share a name,
such as two `useEffect(() => …)` callbacks, are told apart by where the text
puts them, and never by their order or their name: delete the first, write a new
one behind the second, and the cases of the old second stay with the body that
survives. When either text cannot be found, every case the index held for the
file is kept as `overwritten` on every region of it, so a change anywhere in the
file runs every case that touched it.

### From a crossing back to a line

The record joins a block to the file two ways. `sourceDigest` on the module
row names the exact text the ordinals were cut from, and `startLine` and
`endLine` on each block are lines of that text. A diff is charged to lines, a
line lands on the blocks whose range covers it, and a block yields the tests
that crossed it; the procedure is in *Tracing a diff to tests* below.

So whether a change to a handler runs any test depends on where the
edited line sits. Take a component whose render function defines a two-line
`toggle` closure and a one-line `onClick` arrow, recorded with one test that
clicked and one that only rendered:

| edited line | charged blocks | selected |
|---|---|---|
| a line inside `toggle`'s body | `Button/toggle` only | the test that clicked |
| the line `const toggle = () => {` | `Button/toggle`, then `Button` | both |
| the JSX line with `onClick={() => …}` | `Button/anon#0`, then `Button` | both |

A line that is a region's first or last line is also the enclosing region's
text on that line, so the charge extends outward and the tests that merely
rendered are selected. An edit that lands on a line belonging to the handler
alone charges the handler and nothing wider, and a handler no test crossed then
selects no test at all. A one-line handler has no such line, so every edit to
it runs the tests that reached the component.

**Added text is charged for what it does.** A change read from both of its
texts ([step 3](#tracing-a-diff-to-tests)) charges an insertion into a gap no
region spans nothing at all, and what follows applies when it cannot be read that
way. An insertion has no line of its
own in the text the rows are coordinates in, so it is charged to the lines on
either side of the gap it opens — and at a module's top level both of those are
the module, whose crossings are every test that ever imported the file. The
diff includes the added text, so the question is asked of the text instead: a
type, an interface, a signature with no body, a type-only import, each of
them erased before the module runs, which leaves the text that was
already there the whole of what ran, so the hunk charges nobody. A function
declaration is not on that list, because it hoists: it binds its name at the top
of the block the text landed in, over whatever value that name had there, and
the lines above it are the ones the hunk did not touch. Neither is a class
declaration, whose decorators, computed keys, static initializers and base
expression all run, nor an enum the compiler emits, whose function merges into
whatever object its name already refers to, nor a `const`, whose initializer
is work every importer of the module consumed.

## The coverage file

The file you located above declares two numbers. One is the
model version: what `TestCoverage` means, stated by a producer and passed
through a merge. The other is the byte layout, which changes when the model
does not; a file written under another layout is refused rather than
reinterpreted. The container is a `u32` little-endian
header length, a JSON header `{ version, sections }` padded with `NUL` so the
payload starts on an 8-byte boundary, and then the sections. Each entry in
`sections` gives `name`, `offset` from the start of the payload, `length` in
bytes, `width` — one byte for `strings.blob` and the flag and kind columns,
four for everything else — and `rows`, present only on a section stored as
runs. Every section starts on an 8-byte boundary.

Every section is a column, and the columns of one group are indexed by the same
row number. Read a column whose name ends in `.off`, or one described below as a
range, as a compressed sparse row offset column with one more entry than the
parent has rows: child rows for parent `i` are `[off[i], off[i + 1])`.

| Group | Column | Contains |
|---|---|---|
| strings | `strings.blob`, `strings.off` | one UTF-8 dictionary, code-unit sorted, referenced by id everywhere else |
| snapshot | `snapshot.instrumentation` | one string id, the instrumentation the whole file was produced under |
| snapshot | `snapshot.commit` | zero or one string id, the commit the record describes |
| tests | `tests.path` | the test file path, sorted by code unit |
| tests | `tests.complete` | one byte: `1` when every case in the file ran and passed, `2` when that was so and another file's run has since recorded a region it entered under other text, every such region still naming it, `0` otherwise |
| tests | `tests.duration` | the whole milliseconds the test runner reported for the file, `0xffffffff` when it reported none |
| tests | `tests.phases` | five words a file, the whole milliseconds of its prepare, environment, setup, collect and cases phases, `0xffffffff` for a phase the runner did not time |
| tests | `tests.start` | two words a file, the epoch milliseconds the runner started it at, low word then high, `0xffffffff` in both when it gave none |
| tests | `tests.lane` | one word a file, the Playwright worker lane (`parallelIndex`) of the attempt that started first, `0xffffffff` when none was recorded |
| tests | `tests.watch` | one byte, what is known of the Node programs the file started: `0` nobody watched, `1` watched, `2` its runner's process cannot be watched |
| tests | `tests.started` | range into the started rows |
| started | `started.caller`, `started.program` | the repository module that started a Node program, and the program, `0xffffffff` when no file names it |
| tests | `tests.preconditions` | range into the precondition rows |
| preconditions | `preconditions.name`, `preconditions.digest` | a path the test's answer depends on, and the digest it had |
| modules | `modules.path`, `modules.source` | the module path, sorted by code unit, and the digest of its source |
| modules | `modules.blob` | the name git gives the module's text as a blob, as a string id, `0xffffffff` for a module recorded without one |
| modules | `modules.instrumented` | one byte, `1` when the module has blocks |
| modules | `modules.blocks` | range into the block rows |
| blocks | `blocks.ordinal`, `blocks.kind`, `blocks.owner` | position, kind byte, and owning block's ordinal, `0xffffffff` at the root |
| blocks | `blocks.digest`, `blocks.name`, `blocks.path` | identity, as string ids |
| blocks | `blocks.start`, `blocks.end` | first and last line in the source |
| blocks | `blocks.source` | one byte, `1` when the block is a region of the file's text |
| blocks | `blocks.set` | the pooled set of tests that executed the block |
| blocks | `blocks.loadedSet` | the pooled set of tests that had executed the block before their own file began, empty for most regions |
| sets | `sets.blob`, `sets.off` | the pool both of those name: one copy of each distinct set of tests, however many regions name it |

**The text's git name.** `modules.blob` names the text the module's rows were
cut from the way the source index names a file: `git:` and the object name git
gives those bytes as a blob. The two names meet without reading the file, so
`variance coverage` tells whether the checkout still holds the text a region
was numbered in by comparing them, and reads a text only to diff two that the
names say differ. A region whose text the checkout still holds is run over
this text, though a module it calls may have changed since: the name says the
region's code is the code that ran, not that its behaviour was checked. Both names are git's own, in the hash the repository uses,
SHA-1 or SHA-256. A record of layout 11, written before the
column, opens with every module unkeyed, and `variance coverage` counts what
it ran as over a text not known.

**Durations.** `tests.duration` is the runner's own figure for the file, never a
second clock: Vitest's file result, which is its cases alone, Jest's
`perfStats.runtime`, which spans the file's run, Rstest's file duration,
Playwright's `testInfo.duration` summed over the file's tests, or the
`duration` you pass to `startRecording().finish()`. A file the runner reported
nothing for stores the sentinel, and a reader answers it as absent, not as
zero. When two projects record the same file, its duration is their sum, and it
is absent if either is.

**Phases.** `tests.phases` splits a file's time into what is part of a test
and what is not: readying the file in its worker, the test environment, the
setup files, collecting the file — importing it and everything it loads — and
running its cases with their hooks. Vitest reports all five. Jest's `perfStats`
times the environment and the setup files, and the setup module marks where
collecting ended — when jest-circus starts the file's run, before any hook — on
a clock the test's fake timers do not replace, so the rest splits into collect
and cases there; Jest readies no file apart from those, so its prepare is
absent. A mark outside the file's own span splits nothing, and the file has no
collect or cases. A story is timed by its page: `prepare` is the document's
start until the preview is ready, navigation included, which only the first
story read on the document pays, so every later one reads 0; `collect` is
importing the story's file and unmounting the story shown before it; and `cases`
is the render through `afterEach`, or to the phase it ended on when it errored,
was aborted or was read before `afterEach` finished. Phases are summed across
projects and readings as durations are. A record written before phases were kept
opens with every file unphased.

**Lane.** `tests.lane` is the worker lane (`parallelIndex`) the file's earliest attempt ran on. Only Playwright records one. A file with none stores the sentinel and a reader answers it as absent, never as lane 0; a record written before lanes were kept opens with every file unlaned. A join keeps the lane of the earlier start.

**Started programs.** What a Node program loads in a process of its own is not
in the record, so a test that starts one may depend on files its rows never
name. `tests.watch` says what is known of those programs, and `tests.started`
lists them.

In Vitest, Rstest, Jest, `node:test` and Playwright, the recorder watches the
`child_process` functions of the process a file's tests run in. It keeps each
start whose command runs Node: the program, and the nearest repository module on
the stack that asked for it, or the test file where the stack holds none. A
program is a path from the repository root, an installed package's file
included, and a launcher in `node_modules/.bin` is read as the package file it
runs. The same start made twice is one row.

A start is kept with no program named when the command may run Node and does not
say on which file of the repository:

| Command | Why no program is named |
|---|---|
| `node -e '…'`, a program outside the repository, a directory with a `package.json` | no file of the repository is named |
| `node --some-option main.js`, with an option the recorder does not know | `main.js` may be the option's value |
| `npm`, `npx`, `yarn`, `pnpm`, `pnpx` or `corepack` | what it runs is its own to choose |
| a shell line or script that may run Node | only the shell can read its own text |
| `timeout 5 node main.js`, `perl -e 'system("node main.js")'` | another program was handed text that names Node |

A shell line may run Node when its text names Node or one of the package managers
above, or when a word in it is a program that Node runs, or a script handed to
another shell that may run Node. A shell script is judged by its text alone, and
only a generated launcher names its program. A command that is neither is left
out: `git init -q && git add .` is not a start. The text is searched and not
understood, so `git checkout node` is kept as a start that names no program.

A file watched and seen to start nothing is not a file nobody watched, and
`tests.watch` keeps them apart. Starting nothing is an answer only for a
complete file: in an incomplete one, a case that did not run may have started a
program. A case the file itself skips, as `test.skip` does, leaves it complete.
A pytest, Cargo or [JVM](jvm.md) test runs in no Node process, so what it starts
cannot be seen, and its file says so. So does a Vitest or Rstest file whose tests run in a
page, and a story, since the server behind the page may start a program for it;
a file that also ran in a worker keeps what it started there. Every other file
reads as unwatched: a file that one of its projects ran without the recorder, and every file of a
JavaScript record written before `tests.watch`.
Selection does not read these columns: see
[what no record shows](selection-safety.md#what-no-record-shows).

A Playwright spec runs in Node and drives its page from there. The watch is set
up where the configuration is wrapped in `withTestSelection`, and each attempt of
a test answers for itself. One worker process runs many specs, and a worker
fixture or a shared module may start a program once for all of them, so every spec
a worker ran is given all the worker started. A spec's list therefore depends on
which specs shared its worker, and may name a program only another one used. The
spec reads as unwatched when the configuration is not wrapped, or when any attempt
gave no answer:

- its worker died
- its test does not take the recording fixture
- its test skipped itself before its fixtures were set up, from a `beforeAll` or a
  condition such as `test.skip(({ browserName }) => browserName === 'webkit')`

The watch runs from when the recorder's setup loads in the process to the end of
the file, its last hook included. It does not see a program started:

- by a global setup, a configuration file or a custom test environment, or by
  Playwright's `webServer` or a setup project
- from a worker thread, or by a native addon such as `node-pty`
- by a module that took `spawnSync`, `execSync` or `execFileSync` out of
  `child_process` before the recorder loaded
- by a program of another kind whose arguments do not name Node, as in
  `timeout 5 ./cli.js`, or name it only in the environment, as `GIT_SSH_COMMAND` does
- by a shell script that reaches Node without naming it
- by a shell line whose text names neither Node nor the program's path as it
  stands, because the shell works it out: a variable, a pattern or a `~` in the
  path, as in `$PWD/cli.js`, a `PATH` set in the line, or a directory it changed
  to, as in `cd tool && ./cli.js`
- by a shell that reads its commands from its input and has an argument that is
  no option, as in `sh -s fast`
- by a copy of Node under another name

With `isolate: false` in Vitest or Rstest, files share the modules they load. A
program such a module starts once, as it loads or the first time a function is
called, belongs to the file that ran first, and the others do not have it.

**Start.** `tests.start` is when the runner started the file, in milliseconds
since the epoch on the runner's own clock, the earliest of its attempts. Only
Playwright records one today: its fixture reads the clock when it is set up, before
the test's own hooks. A file whose runner gave none stores the sentinel and a reader
answers it as absent, never as zero. When a join folds two records that carry the same file, the
earlier start stands. A record written before starts were kept opens with every
file unstarted. `variance trace --format otlp` prints a recorded run as
OpenTelemetry spans — the run, each file with a start, the phases it timed one
after another from that start, and its cases inside the `cases` phase, the
latter two marked as placed, not measured — so any
trace viewer draws it on a real time axis. A file with no start has no span.
[Trace](trace.md) walks the journey from recording to viewer.

**A file's cost.** What running a file cost is the larger of its duration and
its phases summed. Each counts part of the same run: Jest's runtime spans the
file's run with the gaps between phases, and Vitest's duration is only the last
of its five phases. So a Vitest file that spends 5.4 s importing and 33 ms in
its cases costs 5.4 s, not 33 ms, and a Jest file costs its runtime unless its
phases add up to more. A file without phases costs its duration, and a file
with neither is untimed. Two projects' figures are summed before the larger is
taken, so the cost is that of both runs. `variance ask slowest-tests` ranks
files by this cost and a sharded run places them by it.

That cost stands for a run of the whole file, and a run of a part of it is laid
over it. A name filter, a cancelled run or a failure can leave a file recorded
incomplete: each case that ran and finished then brings its own time in place of
the one it had, the phases before the cases bring theirs, and the rest of the
file keeps the time it had. Where the record or the run kept no cases, or the
cases add up to more than the file took, as ones that ran side by side do, the
cases move nothing. The time is never below what the part itself took, since the
whole costs at least that.
The start and lane stay those of the run before. The programs a part started are
added to those the file had, and a file unwatched in either stays unwatched,
since a case that did not run may have started anything. The next run that completes the
file replaces the time, longer or shorter.

The case index in the coverage record carries the same figure for each case,
in a `tests.duration` column of its own: Vitest's task result, Jest's assertion
result, Rstest's test result, Playwright's `testInfo.duration`, or the
`duration` a case carries in what you pass to `startRecording().finish()`.
Playwright's figure covers the test body, its `beforeEach` hooks and the
fixtures set up for it, and not its `afterEach` hooks or fixture teardown, which
run after Playwright has set it. A retried case is timed as the sum of its
attempts, the same way a file recorded by two projects is. A case is joined to
the runner's report by the id the runner gave it, or by its declaration path
under the file where the runner gives none. A path the file declares twice
cannot be matched to one of the two cases, so neither is timed. A case index
written before cases carried durations opens with every case untimed.

A `tests.limit` column beside it is the time the case was allowed, in whole
milliseconds: the timeout the runner enforced on its body, read by the harness
while the case ran, under Vitest, Jest, Rstest and Playwright, and given as the
case's `limit` to `startRecording().finish()` by any other runner. The limit is
one attempt's, and a case recorded twice keeps the larger, where a runner's `0`
for no limit counts as the larger. The duration
above spans hooks and every attempt, so a passing case can read 5.3 s against a
limit of 5 s, and a retried case more. A case with no limit is absent from the
column, never `0`, and a case index written before the column opens with every
case's limit absent.

A `times.blob` section beside them, with its offsets in `times.off`, is the
time of every statement of the case's own body, one row a case: each line the
body cut at, in the order it first reached them, with the whole microseconds
between the moment that statement began and the moment the next began, or the
case ended. A row is varint pairs, the line as its zigzagged distance from the
line before it, the first from 0, then the microseconds. Nothing is left out or
ranked: a statement that took 3 µs reads 3, and the slowest is read off the
row. A statement in a loop counts as the sum of
its runs, and the time is read on the real clock, so a case under fake timers
is timed as any other. Vitest, Jest and Rstest record it for a case whose test
file [cadence](test-level-coverage.md#which-test-statement-first-ran-a-region)
transforms; hooks are not timed. A case its runner stopped, at a timeout, ends
where that attempt ended, so its statement in flight is timed up to there.
Where attempts of a file overlap, by cases running at the same time or a retry
begun before the attempt before it was closed, a stopped case ends where the
file does, as does every case stopped in that file after it, and can read
longer than the case; a case that finishes is timed whole either way. A retry
adds to the attempt before it. A case whose file was not transformed holds an
empty row, and an index written before the section has none: either way the
case reads as untimed, never `0`. Where no case was timed the section is not
written. Where shards
hold one case twice, the combined record keeps the row that ran longest in
all, and of two as long the lower. No selection, key or
digest reads the section.

A `visits.blob` section, with its offsets in `visits.off`, is the page paths of
every Playwright case, one row a case: how many paths it visited, then each as
its length and its UTF-8 bytes, in the order visited, a path visited twice
twice. After them come the distinct sets of visits the case's regions ran on,
and for each of the case's regions, in region order, one more than the set it
is in, or `0` where its path is not known. A path is
`location.pathname` as the page had it, with no origin, query or hash. A case
whose pages were at no such address holds a count of `0`. A case no page was
followed for, as under every other runner, holds an empty row, and an index
written before the section has none: either way the case reads as having no
paths kept, never as having visited none. Where shards or projects hold one
case twice, one row is kept whole and the two are never joined. A retried case
keeps the paths of the last attempt that opened a browser context, and a region
only an earlier attempt ran has no known path. A region an edit
added, held to its case by the region around it, has no known path until the
case runs again. No selection, key or digest reads the section.

An `endpoints.blob` section, with its offsets in `endpoints.off`, is the
endpoints every Playwright case asked of the application's own origin by `fetch`
or XHR, one row a case: how many, then for each who answered, `1` mocked, `2`
cached, `3` server and `0` not known, and its method, a space and its path, as
their length and UTF-8 bytes. A path has no origin, query or hash. The order is
the one they were first asked in, and an endpoint two parties answered is there
once for each. A case that asked none holds a count of `0`; a case whose
endpoints were not kept, as under every other runner, holds an empty row, and an
index written before the section has none. Where shards or projects hold one case
twice, one row is kept whole, from the run whose visits are kept, and the two
are never joined. A retried case keeps the endpoints of the last attempt that
opened a browser context. The row names no region, so an edit leaves it
as it was until the case runs again. No selection, key or digest reads the
section.

**Attempts.** A runner that retries a case reports one outcome for it, the last,
so a case that failed and then passed reads as a pass. The record keeps what
that outcome folds away, in a `cases.attempts` section beside the case index:
one row for each attempt the runner reported, in order, the one attempt of a
case it ran once included, with how the attempt
ended and, where the runner says them, how long it ran and, for an attempt that
did not pass, the failure's message cut at five hundred characters and its
nearest frame inside the checkout as `path:line`, and how many assertions the
attempt ran, where its runner counted them. Every field but that count is the
runner's own report of the attempt; the count is the runner's own `expect`'s:
under Vitest and Rstest the assertions it ran, and under Jest those that passed.
A pass that ran none reads `0`, and an attempt nobody counted holds no count. Nothing watches the
case's body, because a runner ends an attempt for reasons the body never sees:
its limit, a soft assertion, a failing hook.

| Runner | How an attempt ended | Message and frame | Duration | Assertions |
|---|---|---|---|---|
| Vitest 4.1 and newer | `passed`, `failed` or `skipped`; a limit reads `failed` | every attempt that did not pass | every attempt | every attempt of a case that is not concurrent, under the case runner this package installs |
| Jest | the last attempt as Jest reports it, each earlier one `failed`; a limit reads `failed` | the last attempt; an earlier one only under `jest.retryTimes(n, { logErrorsBeforeRetry: true })` | none | the last attempt, when it passed and is not `test.failing`; none for a `test.concurrent` case |
| Rstest | the last attempt as `passed`, `failed` or `skipped`, each earlier one `failed`; a limit reads `failed` | every attempt that did not pass | none | every attempt of a case that is not concurrent, unless that attempt took its context's `expect` |
| Playwright | `testInfo.status` read against `testInfo.expectedStatus`: an attempt that ended as expected is `passed`, so a `test.fail()` case whose body threw passed, and one expected to fail that passed is `failed`; `timedOut` and `interrupted` kept as Playwright spells them | `testInfo.error`, unless the attempt passed | `testInfo.duration` | none |

A case declared skipped, with `it.skip` or `test.skip` outside its body, never
runs and reaches nothing, so the case index has no row of it and the record
keeps no end. A case that skips once it has started, through `context.skip()`
under Vitest or Rstest or `test.skip()` inside a Playwright body, reached code
before it stopped and keeps the attempt as `skipped`. Jest has no way to skip a
case that is running, so a Jest record holds no `skipped` end.

Under Playwright an attempt's ending is the status Playwright held when the
recorder's fixture was torn down, so a failure in `afterAll`, or in a fixture
torn down after the recorder's, is not in the row.

Vitest counts a repeat as an attempt, like a retry. Under Playwright each
repeat of `repeatEach` is a case of its own in the index, the second named with
a trailing `#1`, and has its own rows. Rstest adds the retries of every repeat
of `repeats` into one count and says nowhere that the case was repeated: a
repeat that passed at once is no attempt, and a case whose count cannot be one
run of retries, because two of its failures carry one retry number, has no
rows. The section lays a case's rows at its row in the case index, as the
last-run layer names a case, so no row repeats the case's id, and stores the
text compressed. A run whose attempts take more than 64 KiB a case of the
index keeps none of them, and says so on stderr rather than failing. A section read against an index of another length, or one an
older build laid by id, reads as not kept. A case keeps the attempts of one
run whole: if two shards of one run both ran it, the record keeps the sequence
whose JSON text sorts first, never one spliced from both. A Vitest older than 4.1 reports no
attempts, and its record has no section. A case you pass to
`startRecording().finish()` carries its own `attempts`. The case's `stopped`,
duration and limit are what they are without the section.

Every case the runner reported an attempt of has a row, so a case run once
pays one. Laid by row and compressed, that costs about 1.3 bytes a case in this
repository: its unit suite of about 15,000 cases records about 20 KB more with a
row for each, 0.4% of its 4.5 MB record. A case was retried when it has an attempt past its
first, never because it has rows. A record without the
section says that attempts were not kept, never that no case was retried: a
build older than attempts wrote it, or its runner reports none, or a shard of
its run kept none, because shards of one run keep the section only when every
shard that ran cases kept it. A run laid over an older record writes the
section only when the run kept attempts and every case it carries from that
record had its attempts kept there: a run that kept none drops the section,
and a run that carries cases from a record without the section writes none.
The carried cases keep their rows, and the cases that ran again take the
run's. Shards landed together are one run here: a case any of them ran is not
carried. A record with the section speaks of the cases it
holds and the runner could name. A case the index lacks, as every case of a file
recorded as a whole is, has no rows, and neither has a Jest or Rstest case
whose name its file declares twice. An attempt whose worker died before the
runner said how it ended has no row either, and the case keeps the rows of its
other attempts. No selection reads the section and no digest a selection compares takes it
in, so a record with attempts selects the tests the same record without them
selects. `variance ask retried-tests` lists the cases whose attempts ended
differently, and the cases whose kept readings passed in one run and threw in
another.

The record also carries the checks a run's Playwright cases declared, in a
`run.checks` section: each declaring case with its file, line and project, the
checks it declares, and per attempt how it ended and which of them it entered as
a step, then the scope the run covered and whether its runner ended it.
Each run replaces the section whole, a run that lands no case included, so it is
this checkout's last run and never crosses a shard landing; a run whose reporter
kept no checks leaves none, which reads as not kept. No selection reads it.
`variance ask not-run` names each declared check a passed attempt did not enter.

The case index also carries what each case said, its
[case preconditions](case-preconditions.md), in a `tests.said` section. Each
distinct `(name, value, site, level)` is one item, and the cases that said it are
a set in the same pool the crossings use, so a value every case of a file says
costs one item and a set the record usually holds already. The section stores
every item, an overridden one too, and a case's row is resolved when it is read.
One more set names the cases a recorder listened to: a case outside it is
unmeasured, a case inside it and under no item said nothing. A case index
without the section, including one written before it existed, opens with every
case unmeasured.

A Storybook run is its own runner, so its figure is the time the run spent on
each story, from its first collection to its decision: the same time
`variance ask costs` answers from and the next run balances its shards on. It is
recorded on the story's row and on its case, once however many times the story
was read, and a story the run did not time is recorded without one.

`variance ask slowest-tests` opens with whose record it read, at which commit and
how old, then lists the cases closest to their limit and the slowest recorded
files and cases, anywhere or under the paths you name. `--over` lists cases alone.
A listed case that timed its statements carries the slowest on one more line.
Where the runs record names the machine each file last ran on, the files are
ranked once per class of machine, under a line that names it: a file that took
4 s on a two-core runner and one that took 1 s on a laptop are two readings,
never one ranking.

**Runs.** A section over sixty-four kilobytes is cut into runs — four thousand
and ninety-six rows of a column, five hundred and twelve strings of the blob —
and each run is compressed on its own. Nothing smaller than a run is
addressable and nothing larger than one is decompressed to read a row, so a
reader that wants the crossings of one region pays for one run and a reader
that wants none pays for nothing. A numeric column is delta coded, zigzagged
and written as varints before it is compressed: these columns ascend almost
everywhere — offsets into the blob, line numbers down a file, the test ordinals
inside one region — and a delta of an ascending column is a small number where
the value was a large one. Deltas are zigzagged because a delta is signed. One
byte per row is already a delta of nothing, so a flag column is compressed as it
stands.

Bytes are what a read costs, so the size rule and the speed rule pick the same
runs. A decoder's work is the compressed bytes it walks, so the run that
compresses to a fifteenth of itself is also the cheapest run to read — eleven
microseconds against the six a bare varint run costs — and the run that resists
compression is the expensive one, at nineteen, for a fifth off its size. That is
why the threshold is stated as a size: a section is stored as runs only when the
runs come out smaller than the column was, and a run compression would have
expanded is kept as the bytes it already is. Compressing what does not compress
buys nothing in either currency. Zstd at two levels, because the runs are two
kinds of data: six for the varints, one for the string blob, which is file paths
and hex digests and gains nothing above it. Against brotli at quality 4 over the
same twenty thousand columns, that is 319 milliseconds of compression down to
120 and a file 86 kilobytes smaller — the blob alone was 187 milliseconds and
7.169 megabytes, against 30 and 7.083. It costs a floor of Node 22.15, which is
where `zlib.zstdCompressSync` arrived. A repository of twenty thousand modules,
six hundred thousand regions and eight million crossings is ten megabytes this
way, a twenty-fifth of what the same snapshot costs as objects, and two thirds
of what is left is the string dictionary.

`TestCoverage` is the model you get from `readTestCoverage`: tests with their
preconditions, modules with their blocks, and on each block the test files that
crossed it. Rebuilding it from the columns is O(bytes). Opening the file with
`openCoverageFile` does not rebuild anything — it parses the section index,
checks that the row counts agree, and gives you a column per section that
decompresses when something in it is asked for. A column answers by the row or
answers whole, and choosing between the two is the difference between reading
one module's regions and reading a repository's. A run reads through the view,
because a selection touches a few modules and never needs the whole model.

The gap is not the decompression. On the snapshot above, opening the file is a
millisecond and half a megabyte of resident memory, answering a diff is single
digit milliseconds, and materializing every column of it — thirteen million
values, each one checked on the way out — is a seventh of a second. Turning
those same values into the objects `TestCoverage` describes is a second and
three hundred megabytes of heap, thirty times the file they came from. Columns
are cheap in both currencies and objects are expensive in both, which is why a
query reads columns and the model is something a caller asks for by name.

What makes the model expensive is repetition rather than size. A path is named
again by every region of its module and again by every crossing that covered
one, so a decode keeps one string per id and hands that one to every use of it.
Decoding each use on its own costs twice the time and close to three times the
heap, for a model that holds exactly the same values.

**Location.** [Where the file is](#where-the-file-is-and-what-to-do-with-it),
above. Nothing beside the snapshot gives its ordinals their meaning: each
module row names its file and the digest of the text its regions were cut from,
and a reader cuts that text again.

## Keys

**Test.** The owner of an observation: the test file's repository-relative
path under a Vitest, Jest, Rstest or Playwright run, because the runner's unit
of scheduling is the file, and a story id under Storybook, because a story is
selected on its own. Two observations of one owner in one write are refused as
a duplicate.

**Module.** The module's repository-relative path, with `modules.source` as
the digest it must still have for its blocks to mean anything.

**Module id.** A probe reports its module as `path@digest`: the
repository-relative path of the file the transform was handed, and the first 32
hexadecimal characters of the SHA-256 of the text the regions were cut from.
`moduleId(path, code)` from `@variance-authority/sense/journal` builds it, for a
driver that writes its own journal. The build writes nothing else down.
Placing probes is deterministic, so one text, one path and one recipe give one
set of ordinals, and every reader cuts the module again from the checkout:

- **The file has the text the digest names.** The reader cuts it exactly as the
  transform did, and every ordinal means the region it meant in the build. Text
  the transform could not parse ran with one mark at its end instead of probes,
  and the reader fails on it too, so the module is recorded as not
  instrumented, as below.
- **The file has other text.** The module is recorded as not instrumented: its
  file is still named, with no regions. Every subject that ran it depends on
  that file's text whole, so a change to it selects those subjects.
- **The file is gone, or the id names no file under the root.** The module is
  left out. The test that ran it is recorded incomplete, so a later run never
  skips it.
- **The digest has a `~` in front of it, as `path@~digest`.** The module ran
  with one mark at the end of its text and no probe inside it: a module the
  [`unprobed` option](../packages/sense/README.md) names, because its functions
  run where a probe has nothing to report to, such as a page, or a module a
  Jest transformer that places its own probes handed back with none in it. The
  reader cuts no regions and records the module as not instrumented, so a
  change to it selects every subject that loaded it.
- **The digest has an `=` in front of it, as `path@=digest`.** The module is
  the file's text as a string, as a `?raw` import gives it, and holds none of
  the file's code. Every subject that loaded it depends on that text whole, so a
  change anywhere in the file selects those subjects. The module gets no row of
  its own: where a subject also runs the file as code, the file's one row says
  which regions ran.

So a transform reads nothing from the rest of the build: ten changed files out
of two hundred thousand are rebuilt in parallel, in any order, by processes that
never meet, and two builds over one repository, such as a Storybook preview and
the application a Playwright suite drives, need no name to keep their ordinals
apart.

**Block, within a file.** `(module row, ordinal)`. Ordinals are unique within
a module and the first block is the module root.

**Block, across files.** `name`, `path` and `kind`: the address, and what kind
of region sits at it. The lay matches `name` and `path`, and then checks
the one remaining condition, whether the kinds agree. Nothing above the block
is part of the match and neither is its digest, so a block keeps its crossings through every edit that leaves it where
it is. A block with no match in the new table is gone, and what was recorded
against it is dropped.

**Precondition.** The pair of path and digest, kept unique per test by the
concatenation `name`, `NUL`, `digest`. A test's preconditions are the files
its answer depended on that the instrument could not see inside: the test
file itself, configuration, fixtures, and modules that were loaded but not
instrumented. This is the record's row for one test, not the seam's
`preconditions` option, whose entries every test declares.

**Crossing.** `(block, test)`. The record stores presence, not counts: a test
crossed a block or did not. Counts exist only in the runtime array and are
gone once the journal is written.

## Finding a row

Ask for a module or a test by path and you pay a binary search: it is found by binary-searching the sorted path column, decoding
one string per probe: O(log M) or O(log T) decodes. A block by ordinal within a
module is a linear scan of the module's block range, O(B).

The tests that crossed a block are the rows `crossings.test[blocks.tests[b]
.. blocks.tests[b + 1])`, O(crossings of that block).

The tests a changed uninstrumented file governs come from a walk of every
precondition row once, O(P), returning the tests by row with the names that
matched. A file no precondition names comes back as unread, which is the signal
that the record has no row for it.

The preconditions of a test are the rows `tests.preconditions[t] ..
tests.preconditions[t + 1]`, O(preconditions of that test).

## Tracing a diff to tests

```mermaid
flowchart TD
  accTitle: How one changed file becomes a list of tests
  diff["a changed file"] --> frame{"recorded over<br/>this text?"}
  frame -->|no| whole["the module, whole"]
  frame -->|yes| read{"read from both texts"}
  read -->|none| nothing["nothing"]
  read -->|"bodies or values"| regions["regions around the lines,<br/>and readers of changed values"]
  read -->|"load, or not read"| lines["every region the lines fall in"]
  read -.->|"no row"| walk["measured importers<br/>in the file graph"]
  whole --> tests["tests that entered them"]
  regions --> tests
  lines --> tests
  walk --> tests
  pre["preconditions"] --> tests

  classDef quiet fill:none,stroke-dasharray:4 3;
  class nothing quiet;
```

A file with no row is read first, with every export counted as changed; the
dashed branch is what that reading cannot answer. A precondition selects on any
change to its file's text, whatever the reading found.

`selectTestFiles` performs the trace one changed file at a time. Each step
below is one stage of that call.

1. **Diff to lines.** `changedLines`, which you can also call on its own, reads
   the old side of each hunk: context lines are not charged, a pure insertion charges the line
   before and the line after, deletions charge the removed lines, a renamed
   file is read under its old name, and a file with no hunks is charged
   whole. The added text of an insertion is kept with the range it charges.
   O(diff length).
2. **Added text the module never runs.** The added text of each such range is
   parsed. A range whose text is nothing but types, interfaces,
   signatures with no body, erased enums, type-only imports and a re-export of
   a name the file already has is dropped before anything is charged: none of
   it is evaluated where the code that already ran could use it. Text that
   parses to no construct at all — a comment, a blank line — is *not* dropped,
   because the same bytes at the same line number are equally a line of the CSS
   or the copy a module renders out of a template literal, and a diff offers no
   coordinate finer than the line. One parse per inserted run.
3. **Reading the change.** When you pass `sourceAt` and the recorded text
   answers it, the file is read from both of its texts: the recorded one, and
   that one with the diff's hunks applied. Each side is parsed twice, whole and
   with every function body emptied, and the file gets one verdict. `none` —
   the two programs are equal without comments, types and formatting — charges
   nothing. `bodies` — what the module does as it loads and every binding's
   value are equal — charges the regions around the lines and never the
   module's own region. `values` charges the same regions, and every region
   that reads a binding whose value moved: in the file, under its own name or
   through an import that brings it back, and in each direct importer on a
   runtime edge, further only through a re-export. A read at
   load charges that module, and an importer that hands a namespace on whole
   charges its module. An import that binds a name is a use by the functions
   that read it, so an import added to a file charges those functions and not
   the file's loaders. A re-export that names what it gives moves that export,
   and charges whoever reads it; `export * from` and `export {} from` are `load`.
   When you pass `root`, the `package.json` each changed file sits under, and of
   every file an added or removed import or re-export loads at any depth that
   the file did not already load, is read for its `sideEffects`: a declared
   file, or an importer that starts or stops loading one, is `load`, and its
   reading lists the declared files in `effects`. Without `root` or `relations`
   an added or removed import or named re-export is `load`, since nothing says
   what it loads. A test that crossed the
   changed module through no importer the graph holds is listed in `unseen` and
   charged nothing. An importer with no row is read from the text the change
   leaves it, which for a file the diff adds is its hunks alone. An importer
   whose text cannot be read charges its module, or, with no row, every test
   step 6's walk finds behind it. A `load` the
   parser gave charges the lines as step 4 does, and a line outside every
   function is in the module's own region, which every test that loaded the
   file ran; a `load` that `sideEffects` declared charges the module. Under
   `bodies`
   or `values`, text inserted in a gap no region spans charges nothing. A file
   without `sourceAt`, whose hunks do not apply to the recorded text, whose
   text does not parse, or on a machine without the scanner's native addon is
   charged by its lines, and `readings` records which. Two parses per side per
   changed file, and one parse per importer of a moved value, plus one more each
   time another path reaches that importer with a name no earlier path brought.
4. **Lines to blocks.** Each charged line costs one scan of the module's
   blocks, O(B). Every synthesized region containing the line is charged. Source
   regions containing it are grouped by span, and the narrowest group is
   charged whole. Each wider group is charged in turn as long as a region of
   the group just charged extends outward, which means its text on that line
   sits beside the wider region's text. A region extends outward when the line
   is its first line, except that the module root and a continuation never do,
   a function also does when the line is its last, and a resume does on any of
   its lines, but only when no region of another kind has its span: every line
   of an awaited expression is evaluated before the await settles. A line no source region contains
   charges every block of the module.
5. **Blocks to tests.** Each charged block's crossings, O(C of those blocks), of
   every row recorded under the path — two builds that read one module are two
   rows, and the answer is all of them. Every changed path is also looked up in
   the precondition table, O(P), whatever its rows hold: a row records which
   tests covered which regions, a precondition marks the observation void if the
   file's text changes at all, and the two are not the same fact. A row does buy
   the path out of *unread*, which is why a module nothing declares is still
   measured.
6. **Files with no row.** Hand the relations graph in through
   `options.relations` and a changed module with no instrumented row under any
   of its names is read as step 3 reads one with a row, with every export
   counted as changed. What that reading cannot answer — no `sourceAt`, a text
   that does not parse, a `load` verdict — and every file with no row that is
   not a module is looked up in the graph, which walks to the files that import
   it. A file something imports as an asset — a stylesheet, an image, a JSON
   file, where no probe can sit — is walked along `asset` and `depends` edges,
   through the stylesheets that import it to the modules that import or declare
   those, and past one of those modules, as from a changed module, only where
   the record holds no row for it. A module is walked along every runtime edge and never `type`,
   and each chain stops at the first test file or module with probes; a module
   without probes measured nothing, so the chain goes on past it. Each file a
   walk stops at answers for itself: a test selects itself, a module with probes
   selects the tests that crossed it, and a module without probes selects the
   tests that declare it. A file with no row selects nobody and takes nothing
   from the chains beside it. A test that mocked the changed module, or a file
   between the two, is cut there. A bumped package is walked from its node along
   every runtime edge to every file that imports it at any distance, and each
   answers the same way. A file with no row selects nobody even when a test
   declares it: a declaration selects on a change to the declared file's own
   text, and a walk selects on no such change. The exception is a file that
   imports a changed asset, or declares a changed file with `/// <depends>`:
   with no row, it selects the tests that declare it too. O(n + m) on the graph per changed
   file, and once more for each file with no row that imports it as an asset or
   declares it.
7. **Unread.** A changed path is read when *some* name the caller passes for
   it has a module row, a precondition or a node in
   the graph. One file is often two names — a package's own suite loads `src`,
   every other package loads the built twin — and each name selects the tests
   its own rows and declarations name; a name the snapshot has nothing under
   selects nobody and takes nothing from the name beside it. A path none of
   whose names is read, and a path the caller gives no name at all, is reported
   as unread. It is a report, not a widening: the skip list is still `whole`
   less `entered`, unless the graph could not be updated to the checkout, when
   the caller runs the tests whose change holds the file. A module that reads
   such a file names it with a `/// <depends>`, and a file every test rests on
   is a precondition, which removes it from `unread`. A name with a row is read
   even when no test names it: the row is the measurement.

The whole trace is O(diff length + inserted text + B per changed module + C of charged blocks
+ P), plus one graph walk per changed file when a graph is supplied, and the
parses of step 3 when a reading is made.

## Tracing a test to what it depends on

Going the other way costs you one row read. A test's preconditions name the files
whose change must re-run it without any block being involved, and its
crossings are the inverse of `crossings.test`: the blocks whose crossing range
contains the test's row. The file has no index in that direction, so listing
every block a test crossed is O(C) over the whole record. `ExecutionIndex` is
the same data in the shape a collector or an editor integration supplies: each
block lists the tests that crossed it with the call-stack depth from the test to
the block. Pass one to `coveringTests` to ask by line or by function name, at
O(M) to find the module and O(B) to place the line in its regions. A line answers
with the regions a change to it would select: the innermost region holding it,
and the enclosing one when the line opens a branch and holds its condition.

## Tracing a block to its place

Take a block row and you have its module row, its ordinal, and its owner
ordinal. The
owner chain is followed by finding the owner's row inside the module's block
range, O(B) per step, at most depth steps. `name` and `path` together read
as a location without the chain: the declaration and the structural position
inside it. `start` and `end` place the block on the lines of the source at
`modules.source`. When the file on disk no longer hashes to that digest the
lines are the record's, not the disk's. A merge notices that and re-cuts the
rows over the text that is there. A file it cannot read at all is treated
differently from one that is not there: a path that has gone leaves the
module to be answered for by name, and a path that refuses to be read retires
the observation instead of keeping it over text nobody has seen.

## Journals

Every runner seam records what one process observed and leaves the fold to the
writer. Read this section when you are wiring a runner yourself; a suite using
the shipped Vitest, Jest, Rstest, Playwright or Storybook seams never sees one.
Three journal shapes exist, and each includes a list of `ExecutedModule`; the
[module id](#keys) after them gives their ordinals meaning:

```json
{ "id": "src/cart/total.ts@9b2f6e0c4a7d1e58b3c09f2a6d4e7b10", "hits": [0, 1, 2, 3, 5, 6], "shared": [0], "loaded": [0, 1] }
```

`id` is the module id the module was instrumented under, `hits` the ordinals whose counter was above zero, ascending,
and `shared` the subset of `hits` whose counter had the `EVALUATING` bit set.
`loaded`, in the worker journal only, is the subset of `hits` whose counter was
already above zero in the snapshot the setup file took before the file's first
test: regions covered as a consequence of loading. Presence only: the counts
never leave the process. The ordinals index the recipe the build instrumented
under — `sense:instrument/presence-v7`, or `sense:instrument/entries-v3` when
the seam was asked for `mode: 'entries'`, which numbers the module and each
function and nothing between. Under `mode: 'loads'`, `sense:instrument/loads-v1`,
a module has no ordinals: its id is spelled `path@~digest`, it is recorded with
no blocks, and its arrival is the only hit it reports. A run refuses to fold a journal, or lay itself
over a snapshot, cut under another recipe. A reader answers from such a
snapshot as it holds it, and names both recipes and the regions the difference
leaves unanswered.

**Worker journal.** Written by the setup file of a Vitest, Jest or Rstest
worker in its `afterAll`, one per test file, as `<pid>-<uuid>.va` under the
run directory `.run-<pid>-<uuid>` beside the coverage file. It is the one of the three that is
never built as those objects: the encoder walks the counter arrays the probes
increment and writes the ordinals out as the gaps between them, so a worker pays
one pass over each array and the reporter reads bytes.

```
journal  "VAJRN" | version | test file | collected | modules | module | module | …
module   1 | id | hits | shared | loaded
hits     count | gap | gap | …
```

`collected` is the moment, in epoch milliseconds as an eight-byte double, the
file finished collecting, and zero where nothing marked it. A module is written
as `1 | id`, and a reader refuses any other tag as a damaged frame. Counts, ids and gaps are varints and text is a length and its UTF-8; ordinals
rise within a module, so a region costs one byte. A run of eight thousand test
files over two hundred thousand modules reports sixteen million module rows. As
frames each row is its module's id and its ordinals as gaps, which is under
half the bytes of the same rows as JSON, and nothing is rendered or parsed as
text on the way. No checksum: one process writes a journal and
closes it, one reader opens it once that process is gone, and the only damage
available to it is a tail that never arrived — which a decode obliged to land
exactly on the end of the frame refuses for nothing.

The reporter cuts each module an id names again from the checkout, folds every journal's `hits` into
crossings and its `loaded` ordinals the same way over the other column, merges
into the coverage file, and removes the run directory. A
shared ordinal is credited to every test file that consumed the module; under
isolation each file consumed its own evaluation and the credit goes to nobody
else.

**Page journal.** The collector that `testSelectionProbes` hoists in front of
every instrumented module installs the page factory and exposes itself on
`globalThis.__variance_authority_execution__` — the name `EXECUTION_GLOBAL`
spells — as `{ version: 1, instrumentation, drain(), reset() }`. `drain`
returns `{ instrumentation, modules }` and zeroes every counter; `reset` zeroes
without reporting. Call `drainExecution(page)` after each subject. You get
`undefined` back from a page with no collector, which means an application built
without probes and is not an error; handle it as its own case. Modules are keyed by the id the page reports,
which is the id the build instrumented them under.

**Journey account.** A **journey** is one execution of one subject, identified
by an opaque id the driver mints and sets on the browser context before the
first navigation. A **head** is a service process, instrumented by its own
build, that reads the id off the requests the browser sends and reports what it
covered under that id. [`journeys.md`](journeys.md) is their page. The type
`JourneyAccount` is what one head reports for one execution:

```json
{
  "version": 1,
  "instrumentation": "sense:instrument/presence-v7",
  "head": "api",
  "scope": "journey",
  "lost": 0,
  "modules": [ { "id": "src/routes/cart.js@4e0a91c37b2d58f6a1c9e3b07d5f2a84", "hits": [0, 1, 4], "shared": [0] } ]
}
```

`head` is the name the service reports under, the name a driver declares in
`heads`. Each module's `id` is a [module id](#keys), so the driver cuts the
service's modules again from the checkout the way it cuts the page's. `scope` is `journey` for crossings
made inside a request that carried a journey cookie and `process` for everything
the process did outside any journey, its own initialization for instance, which
the driver folds into every subject. `lost` counts the earlier accounts this
head could not deliver, and a positive count marks the run incomplete. The
account names neither the journey nor the subject: the id travels on the wire,
and only the driver owns the map from journey to subject.

**The wire.** One execution is one opaque UUID minted by the driver, carried
in the cookie `variance-authority-journey`, and the address a head delivers
to is the cookie `variance-authority-return`, loopback `http` only. A head
reads
both off the request's `Cookie` header, runs the handler inside an
`AsyncLocalStorage` scope keyed by the journey, and when the scope settles
delivers the account as a JSON `POST` to `<return>/journeys`, three attempts,
or through the `__VAW__` sink function when the driver is in the same realm.
The head installs nothing unless `VARIANCE_AUTHORITY_JOURNEYS` is set, and
names itself from `VARIANCE_AUTHORITY_HEAD` when no name is passed. Turned on
and given a watcher's address in `VARIANCE_AUTHORITY_VANTAGE`, it delivers a
request carrying no journey to that watcher as an execution of its own, and
what ran outside every request apart from all of them. The address alone turns
nothing on.
`stitchJourneys` joins every account bearing one id to the subject the driver
minted it for, counts an account under an id the driver never minted as
unclaimed, and marks the whole run incomplete when a declared head stayed
silent, reported another instrumentation id, or lost an account.

## Writing the record

Four ways bytes land in the file. Each is reachable from the imports above.

**Append from a worker run.** The Vitest, Jest and Rstest reporters read every
worker journal in the run directory, fold the `hits` and `loaded` columns into
crossings, merge into the coverage file and remove the run directory. O(sum of
journal sizes).

**Append from a driven run.** Call `recordExecution` with the drained subjects
in memory, one per owner, with the journey accounts already joined through
`joinObservations`. It cuts each module the subjects reported again from the
checkout, refuses when none of them is a file under the root or when one names
another instrumentation id, and folds under `<coverage>.lock`. The lock is
exclusive-create, waited on for ten seconds at a 25 ms poll, and considered
stale after sixty. A module whose file no longer has the text its id names is
recorded as not instrumented. A module whose file is gone is dropped,
and the subject that covered it is recorded incomplete, because a subject whose
crossings cannot all be placed is one a later run may not skip. The fold is
O(hits) over every subject's journal plus O(modules reported) to build the
rows.

**Lay over the previous record.** The native addon's lay brings forward what
the run did not observe, column to column, without decoding either record. One
build records under one set of probes and reads what it wrote, so a previous
record under another instrumentation id is another build's. In the checkout's
[cache](cache.md) it is replaced before the lay, in one printed line. At a path
you handed in it is refused with the reason and left where it is, as is any
record this build cannot read. A test the run observed replaces its previous row. A test the
run did not observe keeps its row, unless no region it crossed survives in the
new table or a region it crossed has a new digest, in which case it is demoted
to incomplete and re-runs on its next selection. An unobserved module whose text on disk changed has its rows
re-cut over that text, one parse per such module, and only a module whose text
cannot be parsed demotes every test that crossed it. The cases the index holds
of a module whose rows moved are laid onto the same cut by address and kind,
so the index answers at the lines the rows hold. A module
none of whose cases land there leaves the index, as a module no run kept
cases of is absent from it. Both sides are indexed
before the walk — modules by path, blocks by their address, name path and
structural path together — so the cost is O(M_prev + M_cur) plus
O(B_prev + B_cur) for each matched module, and the file is sorted on the way
out.

**Fold shards.** `combineRecords` unions the records of a sharded run, coverage
and case parts, in the native addon: O(sum of shard bytes), reading nothing but
the shards. The shards are taken in code-unit order of their paths, so the
record is the same bytes whatever order they are named in. It refuses shards
with differing instrumentation or commit, a test in two shards, and a module with
two source digests. Where shards disagree about whether a module could be
read, the instrumented rows answer: a shard that could not instrument a module
has no rows for the tests another shard recorded running it, and the tests that
loaded the uninstrumented copy already declare it as a precondition. An
uninstrumented row stands only where no shard measured the module, and the
answer is the same whichever shard is read first.

**Encode.** `writeTestCoverage` sorts tests and modules by path, blocks by
ordinal, deduplicates preconditions and crossings, and builds one dictionary:
O(r log r) for `r` rows and strings. It writes under a scratch name and renames
into place, so a reader opening the path sees the previous snapshot or this one
and never the bytes between.

**A run that instruments nothing.** A run that keeps its cases and instruments
no module still writes the file, with the case sections and none of the
coverage sections: no strings, snapshot, tests, modules, blocks or sets. A
record already at the path keeps its coverage as it was, under the new run's
cases. A run that keeps no cases and instruments nothing writes nothing. A
file whose probes fired where nothing could place them is the exception: it is
recorded incomplete, which selects it on the next run, and that row lands as
coverage does. Such a record moves the way any record does: a new
worktree seeds from it, and landing it as a shard with `variance journeys` lays
its cases over the target's without folding any coverage, so it narrows nothing wherever it lands.

## What a reader refuses

Read a column and its values are checked on the way out; a column you never read
is never proven. Validation is paid for where it is used: a column nobody reads is never checked,
because nothing in it was believed. Shape is the exception — the section
index states it, and parsing the index is all an open does, so an open refuses
an index whose row counts disagree: a range column that is not one longer than the rows
it cuts, a column of block properties that does not agree with the block count,
a snapshot without exactly one instrumentation id.

Values are settled by the column that owns them, when something reads it, and
a run at a time where a run is enough to tell. Every string id is below the
dictionary size; every flag byte is zero or one; every kind byte names a kind;
every crossing names a test row; every block's start is at or before its end; a
module is instrumented exactly when it has blocks. A column nobody reads is
never proven, because nothing in it was believed.

Some properties are true of a whole column and of no run of it, and those are
settled when the column materializes: string offsets and the two range columns
start at zero and end at the length of what they cut; ordinals are unique within
a module; the first block of a module is the root, of kind `module`, with no
owner, and every other owner names an earlier block of the same module. Reading
such a column by the row goes straight through, on the bargain the crossings
already make — what a bad bound could do to a reader walking rows is refused by
the column the bound indexes, and a pair that runs backwards is a loop that does
not execute. `blocks.tests` has no check of its own for that reason: selection
reads two of its rows per region it looks up and never the column, and a
bound either lands in the crossings or is refused by them.

Any of those stops the selection with an error, so a corrupt file never narrows
a run.

A file that holds case sections and no coverage section opens as a record
without coverage, `RecordWithoutCoverage`, and not as a record of tests that
reach nothing. Selection does not narrow by it: `variance select` prints that the
record holds no coverage, and imports select. A run writes one when it keeps its cases and instruments
no module. It travels like any record: `variance share` publishes it under the
commit its cases were recorded at, and a worktree fetches it from the mainline
and lays it under its first run, and imports still select. A file that holds some
of the coverage sections and not the others is refused as broken.
`withoutCoverage` answers from the header alone.

One older layout is read rather than refused: the one written before
`tests.duration` existed, which the JVM agent still writes. It opens with every
duration absent, and a merge over it writes the current layout. The agent
writes `tests.watch` in it, with every test marked as one that cannot be watched;
without that column every test reads as unwatched. A duration
column that is missing from a current file, or that does not have one row per
test, is refused at open.

## Complexity summary

| Operation | Cost | What pays it |
|---|---|---|
| instrument one module | O(length) | `instrument` |
| resolve the counter array | once per process that evaluates the module | the probe |
| record a hit | O(1) | the runtime counter |
| open the file | O(sections), no decode | `openCoverageFile` |
| one row of a column | O(run), decompressed once | a column read through the view |
| decode to the model | O(bytes) | `readTestCoverage` |
| module or test by path | O(log M), O(log T) decodes | a binary search of the path column |
| block by ordinal | O(B) | the module's block range |
| tests that crossed a block | O(crossings of the block) | the `blocks.set` range |
| tests governed by a file | O(P) | a walk of the precondition rows |
| diff to tests | O(diff + B per module + C charged + P) | `selectTestFiles` |
| graph walk, when a graph is supplied | O(n + m) per changed file | `selectTestFiles` with `options.relations` |
| blocks a test crossed | O(C) | the crossings column |
| tests covering a line | O(M + B²) | `coveringTests` |
| fold worker journals | O(journal bytes) | the reporter of a runner seam |
| record drained subjects | O(hits + modules reported) | `recordExecution` |
| lay over the previous record | O(M_prev + M_cur + Σ B) | `landedCoverage` |
| re-cut an unobserved module's rows | O(module length) | `landedCoverage`, per changed module |
| fold shards | O(Σ shard bytes) | `combineRecords` |
| encode | O(r log r) | `writeTestCoverage` |

**Further:** [`selecting.md`](selecting.md) for what a run does with the
answer · [`source-structures.md`](source-structures.md) for the static side ·
[`journeys.md`](journeys.md) for executions that cross processes.
