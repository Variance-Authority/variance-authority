<p align="center"><img src="https://variance-authority.dev/mark.svg" alt="Variance Authority mark" width="72"></p>

# @variance-authority/sense

> Which components and tests a source change reaches: test selection and impact analysis from a versioned index of a checkout.

Part of [Variance Authority](https://variance-authority.dev).
Point your coding agent at [`llms.txt`](https://variance-authority.dev/llms.txt).

Use this package to cut a test run down to the files a diff can actually affect.
It adds probes to your product source while your tests run, records which test
file covered which region of which module, and later answers a unified diff with
the list of test files that provably did not go near it. Wrap your runner
configuration once and set `VARIANCE_AUTHORITY_SINCE`, and [the runner](https://variance-authority.dev/docs/supported-frameworks#leave-out-the-tests-a-change-did-not-reach) leaves those files out itself, or gets the list of paths to skip.

It answers four questions:

- Which test files covered the source regions a diff touches, and which can you
  skip?
- How far did the change travel to reach each of those tests, so you can run the
  near ones first?
- Which files and components can a changed file reach, from a scan of the
  checkout alone?
- Which named test cases covered a given function or line — the query an editor
  or a coding agent asks.

All four work from a wrapped runner. The fourth reads the per-case index the
run writes beside its snapshot, and every host this package reaches writes one —
[what each one gives the recording](#what-each-host-gives-the-recording) is one
table.

Skip this package if your tests run somewhere it cannot instrument, or if you
need to exclude individual test cases rather than whole files: selection returns
test *files*, and the runner still collects and executes every case inside each
one.

```bash
npm install --save-dev @variance-authority/sense
```

Node 22.15 or newer. Vitest (`^4.1.0 || ^5.0.0`) and Jest
(`^30.0.0`, with the `@jest/globals` and `jest-circus` it installs) are
optional peer dependencies: install the runner whose seam you use, and your own
copy is the one that runs. Under an older Jest, a
configuration that selects throws while it loads and names the version it
found. Storybook and Playwright come from sibling packages rather than from
here, and are covered below.

## Cut a Vitest run down to a diff

Wrap the configuration once. `withTestSelection` keeps your plugins, setup
files, and reporters, and adds instrumentation, collection, and persistence.
The probes go in after your plugins, as they do in
[a build](#record-what-a-driven-page-executed), so a compiler that reads
syntax compiles the same output under the suite as it ships.

A plugin ahead of the probes that rewrites a file and returns no source map
stops the run, with an error naming the plugin and the file. Vite reads a
missing map as one that moves nothing, so probes placed through it would count
code that did not run. Return the map, or `map: null` when no position moved:
a `map: null` with text that changed the file's line count, other than by
appending to it, stops the run the same way.

Two kinds of file still reach the seam before your plugins read them. A test
file has its lines marked for its cases first, so a compiler that reads a test
file's syntax reads those marks. Under browser mode, every file is probed first,
as it was before.

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config';
import { withTestSelection } from '@variance-authority/sense/vitest';

export default withTestSelection(
  defineConfig({
    test: { include: ['src/**/*.test.ts'] },
  }),
);
```

Commit this setup, then run the suite once as you normally would. That run
writes a **snapshot**: a binary record of which test file covered which probed
region of which module. One made before the commit is not used to select.
From then on, the runner can skip what a diff cannot reach.

### Let the runner skip them

Set `VARIANCE_AUTHORITY_SINCE`, and the wrapped configuration reads the
selection `variance select` prints, from `@variance-authority/cli`, and removes
the skipped files before Vitest starts any of them:

```bash
VARIANCE_AUTHORITY_SINCE= npx vitest run
VARIANCE_AUTHORITY_SINCE= VARIANCE_AUTHORITY_AT_DISTANCE=0-2 npx vitest run
```

Set and empty, the variable reads each test from the commit the snapshot names.
Set to a ref, it also names the base for a snapshot that names no commit.
`VARIANCE_AUTHORITY_AT_DISTANCE` takes one range of hop counts, read as in [Take
one range of hop counts at a time](#take-one-range-of-hop-counts-at-a-time), and
a value that is not a range fails the run. Before the first file starts, stderr
shows one line: `selected 12 of 340`, `selected none of 340, so none of them
runs` and whether the change reached none of them or a leg left them for a later
run, or `declined:`, the affected file the suite rests on and the `before` entry that reaches it, in
which case [every file runs](https://variance-authority.dev/docs/test-an-edit#when-the-record-cannot-answer). Where the record cannot answer, only the files that
import a changed file run. `VARIANCE_AUTHORITY_RAN_AT=<commit>` is `variance select --ran-at`:
in a merge queue's group of one, it names the pull request's tested commit,
and `VARIANCE_AUTHORITY_SINCE` the base the queue merged onto; beside an empty
`VARIANCE_AUTHORITY_SINCE` it fails the run
([a pull request in the merge queue](https://variance-authority.dev/docs/selecting#a-pull-request-in-the-merge-queue)).
A test file the snapshot has never seen runs. A run the
selection leaves nothing to run — `selected none`, or a shard that took none of
the files kept — passes: the seam sets `passWithNoTests` for that run. A run
that drops nothing keeps your setting.

The files are removed in a `sequence.sequencer` that wraps the one your
configuration names, before it shards and sorts, so every shard divides the
same list. `--shard` places that list by whole files, by the time each file took
on the last recorded run, or by file count when the record has no times, as [sharding](https://variance-authority.dev/docs/sharding) shows. Your sequencer still sorts
each shard, but it does not choose the shard's files. When you name none, the files start in [an order worked out from
the recorded times](https://variance-authority.dev/docs/sharding#what-order-a-shard-starts-its-files-in). A shard that selects needs
[the plan's reading](https://variance-authority.dev/docs/sharding#start-only-what-the-change-needs). Watch mode does not select.
`@variance-authority/cli` has to be installed in the project; when the checkout cannot resolve it, the run fails and the message
names the package.

`VARIANCE_AUTHORITY_GRAIN=case` also skips, inside each selected file, the
cases that entered none of the changed regions. The sequencer writes their
names to one file before any worker starts, and the case runner marks them
skipped in `onCollected`, as `it.skip` would; under Jest, a `jest-circus`
`run_start` handler does the same. Nothing reaches argv. A file runs whole
whenever the record cannot say which cases the change reached, and a file run
in part is recorded incomplete, so the next selection runs it whole, and while
some test file was last finished at an earlier commit than the latest run,
every file runs whole. File grain is the default; any value other than `file` or `case` fails the run.

### Ask for the skip list yourself

A runner with no seam, or a program that decides for itself, reads the same
answer from the API:

```ts
// select.ts, in a package with "type": "module".
// Run it with your own TypeScript runner, or drop the types and run it as .mjs.
import { readFile } from 'node:fs/promises';
import { changedLines, textAtRecording } from '@variance-authority/sense/change';
import { narrowByExecution } from '@variance-authority/sense/selection';
import { testCoverageFile } from '@variance-authority/sense/record-location';

const root = process.cwd();
const diff = await readFile('change.diff', 'utf8');

const { whole, entered, unread, stale } = await narrowByExecution(
  testCoverageFile(root),
  diff,
  { sourceAt: textAtRecording(root, changedLines(diff).keys()), root },
);

const reached = new Set(entered);
const skip = whole.filter((test) => !reached.has(test));

if (unread.length > 0) console.error(`the record says nothing about: ${unread.join(', ')}`);
console.log(skip.join('\n'));
```

Produce `change.diff` with `git diff <base> HEAD > change.diff`, or any unified
diff over the same checkout. Hand the runner every test file it would have run
**except** `skip`.

Ask for the skip list rather than the run list. A snapshot can only ever justify
*exclusions*: a run list has to be right about every test that exists, while a
skip list only has to be right about the tests it names, and a test it wrongly
leaves out of the skip list costs a test run rather than a missed regression. A
missing snapshot, a snapshot from another machine, and a first run all leave
`whole` empty, so `skip` is empty, so the suite runs.

### What each field means

- `whole` — the tests whose observation was complete. A test in `whole` and not
  in `entered` is one the record positively proves this diff did not reach.
- `entered` — the tests the diff reached. Never read an empty `entered` as "run
  nothing": *this diff reached nobody* and *this snapshot recorded nobody* are
  opposite facts, and `whole` is the only thing that separates them.
- `unread` — changed paths the record has no row or declaration for, and the
  graph has no node for when you pass `relations`: a README, a script the tests
  spawn, a file outside the directories you scanned. It is a report, not a
  reason to run more. A module that reads such a file names it by a
  `/// <depends>`, and with `relations` a change to it selects the tests that
  load that module and the path leaves `unread`. Print it so the operator can see what nothing
  recorded.
- `stale` — modules whose text on disk no longer matches what their rows were
  recorded over. A report rather than work: a stale module is already charged
  whole inside `entered`. It comes back empty unless you pass `sourceAt`,
  because nothing looked — which reads exactly like frames that agree.
- `because` — one entry per selected test, in the order of `entered`, listing
  every reason it is there: a `region` (file, name, path and lines of a
  recorded block a changed line charged), a `precondition` by name, a
  `reader` (a place in `reader` that reads the value `name`, declared in `file`,
  that the change altered), or an `importer` with the trail from the changed
  file to the file the test was found through. Print it beside each path a
  watch loop runs.
- `readings` — one entry per changed file, saying how the change was read. A
  `verdict` of `none`, `bodies`, `values` or `load` is what the edit does; `names`
  lists the values it altered, `effects` the files whose package declares that
  loading them does something, and `unseen` the tests that loaded the file
  through no import the graph holds. An entry with `unread` instead was charged
  by its lines: `source` when you passed no `sourceAt`, `hunk` when the diff
  does not apply to the recorded text, `parse` when a text does not parse, and
  `addon` when this machine has no native scanner.

Pass `root` so a file's `package.json` is read for its `sideEffects`; without
it no file is read as `load` on that account.

`selectTestFiles` returns `entered` alone, for a caller that has established the
second half some other way.

### Ask one stage alone

`narrowByExecution` runs every stage of selection in a fixed order: it cuts the
suite's ignored files out, routes each file by whether the record measured it,
reads the change, charges regions, reads the preconditions and walks the
graph. A system that already knows which files moved, or a simulation over
files and lines nobody wrote, needs one of those stages and no diff. Each stage
takes values and an open record, reads no git, and reads the checkout only
through `root` when you pass it. The composition calls the same stages, so a
stage asked alone answers as it does inside the whole:

```ts
import { askCoverageFile } from '@variance-authority/sense/coverage';
import { changeOfFiles } from '@variance-authority/sense/change';
import { testsEnteringFromView, testsLoadingFromView } from '@variance-authority/sense/selection';
import { testCoverageFile } from '@variance-authority/sense/record-location';

const files = ['src/cart.ts', 'src/cart.css'];
const { entered, unanswered } = askCoverageFile(testCoverageFile(process.cwd()), (view) =>
  testsLoadingFromView(view, files),
);
// entered: every test that loaded src/cart.ts; unanswered: ['src/cart.css'], which has no row.

const lines = { lines: new Map([['src/cart.ts', [{ start: 40, end: 42 }]]]), hunks: new Map() };
askCoverageFile(testCoverageFile(process.cwd()), (view) =>
  testsEnteringFromView(view, lines, { precision: 'function-use' }),
);
```

Every stage answers `{ entered, because, unanswered }`. `unanswered` lists the
files that stage holds no answer for; no stage selects more because of them.

| Stage | Asks | Answers |
|---|---|---|
| `changeOfDiff`, `changeOfFiles` | a unified diff, or a list of paths changed whole | the `Change` every other stage reads |
| `changeOfPaths` | a change and paths | the part of the change that moves those paths |
| `ignoredChange` | a change and the suite's `ignore` globs | what is kept and what is ignored |
| `routesFromView` | paths | `coverage`, `relations` or `nothing` per file |
| `testsLoadingFromView` | paths | every test that loaded each file: `file-use` |
| `testsEnteringFromView` | a change, and `region-use`, `function-use` or `file-use` | every test that entered the regions the lines fall in, with `stale` and `readings` |
| `testsDeclaringFromView` | a change, and `sourceAt` | every test that declared a changed file as a precondition, less one that ran the text it arrives at |
| `graphReachFromView` | paths and `relations`, and `moved` exports | the tests the import walk reaches: what `file` and `symbol` add; a file `moved` does not name is walked whole |
| `importersFromView` | a change, `relations` and `sourceAt` | the nearest measured importers' tests of each file with no row |
| `dependsReachFromView` | ignored paths and `relations` | the tests of the modules that `/// <depends>` on them |
| `readRowlessFromView` | a change, `relations` and `sourceAt` | the readers of a new or unmeasured module's exports, and its `readings` |
| `narrowByChangeFromView` | a change, and the options above | all of them composed: what `narrowByExecution` returns |

Given `sourceAt`, `testsEnteringFromView` checks the record's frame and reads
what the lines moved, as the composition does: rows cut from another text are
`stale` and charged whole. Without it, lines are read as given, in the
coordinates of the text the record was cut from. Lines with no hunks say where
a file moved and not what it became, so no parser reads them: they are charged
as given, and no declaring test counts as having run the text they arrive at.

A file one stage answers can still be another's question. A test can enter a
file and another declare it, and a file a test declares is still walked up
its importers for every other test. So the stages asked by hand give the
composition's answer only when each one gets the part of the change it reads
there: the suite's `ignore` cuts the change first, and the preconditions read
all of it, because no glob undoes a declaration.

```ts
const { kept, ignored } = ignoredChange(change, ignore);
const read = readRowlessFromView(view, kept, options);
const entered = new Set([
  ...testsEnteringFromView(view, kept, options).entered,
  ...testsDeclaringFromView(view, change, options).entered,
  ...read.entered,
  ...importersFromView(view, changeOfPaths(kept, read.unanswered), options).entered,
  ...dependsReachFromView(view, ignored, options).entered,
]);
```

The three stages that end in the walk each read the precondition table, which
the composition reads once. When you need the whole answer and which stage
selected each test, ask `narrowByChangeFromView`: every reason in its
`because` names its stage, `region` for coverage, `precondition`, `reader`
for the reading and `importer` for a walk.

Without `root`, no stage reads a package's `sideEffects` or resolves an
import, so an edit that adds or removes an import is read as `load`, as it is
when no `relations` hold the file. A
simulation over a record and no checkout answers what the composition answers
without `root`, not what it answers in the checkout.

The two stages before the route,
what an install moved and what the harness rests on, are `beyondReach` and
`beforeReach` in `@variance-authority/core/relate`, and they take values too.

## Where the snapshot lives, and when it is rebuilt

`withTestSelection` writes coverage data as operational state, not source. By
default the cache is `node_modules/.cache/variance-authority` inside the
checkout; a clean install or ignored-file cleanup can remove it.

```text
<cache>/test-selection/<digest>/coverage.bin
```

`<cache>` is [your cache](https://variance-authority.dev/docs/cache).
`<digest>` is taken from the checkout's path as seen from the cache directory, so two checkouts write no
file in common but `.work/index-turn` and `.work/index-turn.holder`, the lock that lets
[one checkout of a repository index at a time](https://variance-authority.dev/docs/source-index)
and the file that names its holder. `testCoverageFile(root)` returns that path,
and `sourceIndexPath(root)` the source index beside it. A git worktree gets
`.work/<its own digest>/` in its own cache, which is inside the worktree at the
default location. Its coverage reads both layers and writes only its own, so a
worktree cut this morning inherits what the repository already recorded. Its source index is its own too,
and the first update in it starts from another checkout's index and reads only the
files that differ from it. Pass `coverageFile` in the options to put
it somewhere you name instead — a CI job that uploads the file as an artifact
needs that.

A repository that runs more than one test suite declares each of them, with its
kind, under `suites` in the root `variance.config.json`:

```json
{ "suites": { "unit": { "kind": "unit" }, "stories": { "kind": "visual" } } }
```

The kind is one of `unit`, `integration`, `e2e`, `visual` and `job`. Each declared
suite records on its own, at `<digest>/suites/<name>/coverage.bin`, and every
seam takes a `suite` option that names the one it runs, as in
`withTestSelection(config, { suite: 'unit' })`. A run under one suite never
replaces what another suite recorded. A seam that names none records into the
only declared suite. Among several it stops before the run starts, as does a
seam that names one the file does not declare. `declaredSuites(root)` returns what the file declares, and
`testCoverageFile(root, { suite })` the path of one suite's record. A
repository that declares no suites keeps the one `coverage.bin` above.

**Built** as a side effect of a wrapped run: every test file writes a journal,
the reporter folds them when the run completes, and the result is landed over
whatever was there before. There is no separate build step. This package
records evidence and answers questions about it; the caller owns the inventory
of current test files and the dispatch, and a wrapped runner removes what a
selection skips only when [`VARIANCE_AUTHORITY_SINCE`](#let-the-runner-skip-them)
is set.

**Cached in CI** by caching `<cache>` whole and restoring it
to the same absolute checkout path it was written from. Nothing about the branch
or the commit belongs in the key for correctness, but vary the key anyway so
each job writes a new entry and starts from the newest one that exists.
[The source index](https://variance-authority.dev/docs/source-index) gives the
worked cache configuration; the same rules and the same directory cover the
snapshot.

**Retired** per test file rather than wholesale. Each test-file observation
records the identities of its own source, its configured setup, and any
additional preconditions. Changing one of those starts a new **generation** for
that file — its current batch of crossings against one fixed set of
preconditions — and the inherited crossings are retired. An inherited module
whose text on disk no longer matches its rows is read the way selection reads a
diff, from both texts: an edit that runs nothing differently — a type, a
type-only import, a comment — marks no test; an edit inside function bodies
marks the tests on the regions it moved, gained, or left with no region; an
edit to what the module does as it loads marks every test that loaded it. A
marked test is partial and runs at the next selection, and when either text
cannot be read, every test on a moved region is marked. An observation is complete only when every leaf task in its file
passes; a focused, skipped, or failed run is partial, contributes its
crossings, and can never justify a skip.

**Invalidated whole** only by being unreadable, which stops the selection with
an error. Delete the digest directory to start again: until a run writes the next snapshot, [the test files that import a
changed file run](https://variance-authority.dev/docs/selection-safety#before-the-first-recorded-run).

## What selects what

A changed file selects by how the snapshot records it.

- **A product module** selects the tests that covered the changed region.
- **A test file** selects itself: nothing covers a test, so its own edit is the
  only thing that can run it.
- **A precondition** selects every test it governs, which is what declaring one
  is for. A `preconditions` entry governs every test of the run, so declare what
  every test rests on, such as compiler settings. A fixture a test reads with
  `fs` goes in the module that reads it as `/// <depends path="…" />`.
- **A module with probes and no crossings** answers: the build read it and
  nobody covered it.
- **A module with no row at all** selects nothing from the record: nothing
  loaded it, every test that imports it mocked it, or it sits outside what the
  run instrumented. Pass `relations` and `sourceAt` and it is read, with every
  export counted as changed; the nearest files that import it and have a row
  answer for what that reading cannot (below). An importer with no row is read
  from the text the change leaves it, so a file the diff adds charges only the
  functions that read a changed export. It is listed in `unread` when no test
  declares it and the graph has no node for it either.
- **A stylesheet, image, or JSON file** can take no probe, so it never has a
  row. Pass `relations` to answer it through the graph instead (below).
- **A file the suite ignores** selects only the tests that declared it. Pass
  `ignore`, globs from the repository root (`!` takes a file back out), and a
  changed file one matches loses its regions and its import and asset edges,
  keeps its preconditions and `/// <depends>` edges, and is listed in `ignored`.
  A module that declares it answers by its own row, and one with no row as
  any unmeasured file does: by its importers, or declined. A
  unit suite under jsdom paints nothing, but its assertions may still read
  class names or asset values. Ignore a specific stylesheet or image only after
  checking that its contents cannot affect that suite, for example when its
  transform replaces that file with a fixed stub. `variance select` reads the
  selected suite's `ignore` list from `variance.config.json`.

Each changed file is first read from both of its texts, and the verdict decides
what is charged, as [running less of the
suite](https://variance-authority.dev/docs/selecting#what-a-change-to-a-modules-top-level-runs)
describes. A file that cannot be read is charged by its **lines**, in the
coordinates of the diff's own base revision; so are the regions a `bodies` or
`values` verdict charges. The line rules, stage by stage with their costs, are
in [tracing a diff to
tests](https://variance-authority.dev/docs/execution-record#tracing-a-diff-to-tests).

A module the instrumenter could not parse is recorded with
`instrumented: false`; selection widens to every test that loaded it, each of
which treats the module as a precondition. When another build did instrument
the same file, that build's row answers, and the uninstrumented row takes
nothing from it.

### Answer a file with no row through the import graph

`narrowByExecution(file, diff, { relations })` walks from a stylesheet, image
or JSON file through `asset` edges — the kind the scan gives an import of
anything that is not a module — and `depends` edges, which a module draws with
`/// <depends path="./rules.json" />` to a file it reads without importing it.
The walk goes through the stylesheets that import the file to the modules that
import or declare those. From one the record holds no row for, it goes on to that
module's own importers, as below. Build `relations` with
[the scan](#scan-the-checkout-for-the-file-graph).

A module with no instrumented row under any of its names, when it could not be
read or its verdict is `load`, is walked the same way along every runtime edge, never `type`, and each chain stops at the first test
file or instrumented module it reaches. A module the build could not instrument
is walked past, and its tests come from the preconditions. A test that mocked
the changed module, or the file it loaded it through, is cut.

A bumped dependency changes no line anybody recorded. Pass the names whose
install moved as `packages`, beside `relations`, and each is walked from its
package node: back through the packages that rest on it, to the files that
import them, and on to the tests. Compare two lockfiles with
[`changedPackages`](#read-which-packages-the-install-changed) to get the names. A package only a `type`
import names reaches nothing.

Each chain answers for itself. A chain ending at a module the record measured
selects the tests that ran it; a chain with no measured module or test on it
selects nobody, and takes nothing from the chain beside it. The walk uses the
edges the scan read; an import the scan could not read is not one of them.

A snapshot that stores a file under another name — the built twin a sibling
package's tests loaded — is looked up under every name `knownAs` returns for it,
and each name selects the tests recorded under it.

### Options on the Vitest seam

The optional second argument accepts `root`, `suite`, `coverageFile`,
`include`, `unprobed`, `preconditions`, `mode`, `placement`, `continuations`, `cadence`, `selection`, and `record`.

| option | default | use it when |
|---|---|---|
| `root` | the configuration root, then the current directory | the configuration is evaluated outside the checkout it records. Recorded paths are relative to the checkout that contains `root`, never to `root` itself, so a package-level configuration and a repository-level one name a file the same way. Relative option paths resolve against `root` |
| `suite` | none; the only suite when the root config declares one, required when it declares several | the repository declares its suites, and this configuration runs one of them. It cannot be combined with `coverageFile` |
| `coverageFile` | the cache path above | CI needs a named artifact |
| `include` | JavaScript and TypeScript modules, less test, spec, dependency and built-output files | restricting instrumentation to product source; it receives each absolute module path, except for a build whose sibling map leads to exactly one source: it receives that source's path first, and the module's own only if it refuses the source ([below](#a-library-loaded-from-its-build)) |
| `unprobed` | none | product source a probe cannot sit in, such as a module whose functions you hand to `page.evaluate`, where the first probe throws. It is asked under the same names as `include`, and wins over it; the module runs unprobed with a mark at the end of its text, and a change to it selects every test that loaded it. A module you build into a bundle and inject into a page is not loaded by any test, so no mark reaches it: name the bundle's entry in the [`before`](https://variance-authority.dev/docs/changes-before-and-beyond#how-a-change-before-reach-is-declared) of the suite that injects it. To leave out one loop and not a module, use [a comment in the code](https://variance-authority.dev/docs/selecting#leave-a-hot-loop-out) |
| `preconditions` | the config file Vite loaded, the local modules it imports, and the configured setup files | naming a file the runner reads without Vite knowing, such as compiler settings. A change to one runs every test the run records, so a fixture a test reads goes in the module that reads it as `/// <depends path="…" />` instead. Each entry is the path of one file that exists before the run starts, so write a generated file before the runner starts. A glob, a directory, a missing file or a file only a test writes, absent when the run starts, is refused before the first test. A project's entries are read when a test file of that project is in the run, and the entries of the configuration listing the projects when any project has one; a command that runs no test, such as `vitest list`, and a run with no test file are not refused, except that Rstest refuses a run with no test file in a page or in a watch session, where it cannot tell one yet. Jest, and Rstest in a page, start their run after global setup, so each accepts a file global setup writes, but that file moved during the run: every test declaring it is recorded incomplete and runs again |
| `mode` | `'presence'` | `'entries'` records module and function entries only, and nothing inside them. `'loads'` records which files each test file loaded and nothing inside them: no module is probed, each one runs with one line added after its own text, and a change to a file selects every test file that loaded it. A record made so has no cases, so `continuations` and stories do not apply to it ([below](#record-only-what-each-test-file-loaded)). Which `precision` each mode answers, and what each costs: [record as finely as you select](https://variance-authority.dev/docs/selecting#record-as-finely-as-you-select) |
| `placement` | `'after-transforms'` | `'before-transforms'` places the probes in the file as read, ahead of your transforms, for a run whose transforms only strip types or JSX ([below](#place-the-probes-ahead-of-your-transforms)) |
| `continuations` | off | a case's work outlives it, or the suite is deliberately concurrent ([below](#record-which-case-covered-a-region)) |
| `cadence` | on | `false` leaves test files as you wrote them, and the record without the test line that reached each region and without the time of each case's statements ([below](#record-which-test-line-reached-a-region)) |
| `selection` | read from `@variance-authority/cli` when `VARIANCE_AUTHORITY_SINCE` is set | you compute the selection yourself: a function returning the `SuiteSelection` whose `skip` the run removes |
| `record` | on | `false` runs a second configuration over the same selection, such as one that shares modules between files: the run selects and places its files from the record as a recorded run would, and instruments, writes and lands nothing. A file whose cases the selection cuts runs whole. Vitest's seam only for now; Jest's and Rstest's record every run they select |

The config file Vite loaded, the local modules it imports and the configured
setup files become preconditions automatically, and the runtime's own setup file
is placed ahead of them so a setup file that loads an instrumented module finds
the counter factory it needs. A setup entry that names a package
rather than a file is not a precondition, since no diff mentions it.

Vitest runs `globalSetup` and its teardown in the controller. A wrapped test
project records as preconditions its setup entries and the checkout's modules
the controller loaded by the time the run settles. Test configurations that run
setup in the same controller share those modules. Workers record their own cases.

Under `isolate: false` a run still records every file that consumed a module as
having covered it. A file consumes a module by running something in it: a module
of nothing but constants, evaluated once for an earlier file and only read by the
next, is recorded for the file that evaluated it and not for the reader. Under
`mode: 'loads'` a file is recorded as loading every module the shared realm
already held when it started, as well as what it loaded itself, since nothing it
does tells the module cache apart from a module it imported: no file is missed,
and a file that imports less is selected by more.

Each file's setup snapshots every counter before its first test runs, so a
region already covered by then is recorded as **loaded** by that file as well as
crossed by it — a function that ran because the module was imported rather than
because a test called it. `loadedBy` on the block is where you find it.

**A configuration with `projects` needs the wrap in two places:**

- **Wrap each project.** A Vitest project inherits neither plugins nor setup
  files from the configuration around it.
- Keep one wrap at the root for the reporter that folds the run.

A project's config file, the local modules it imports and its setup files are
preconditions of that project's tests and of no other project's, so a change
to the browser project's setup file does not rerun the unit tests. The root
configuration decides which projects exist, and is a precondition of every
test.

A root-only wrap is the shape that looks right and records nothing: the reporter
runs, the file is written, and it lists no source under any test. That run
prints a warning on the way out — `instrumented 0 modules across N test
file(s)`.

### Place the probes ahead of your transforms

By default every seam places the probes after your transforms: each module is
read once from disk, its regions are cut from that text, and the probes go into
what your transforms wrote, where their map carries each region. A compiler
that reads the syntax it compiles, such as Compiled or React Compiler,
then reads your file without probes in it. That costs a second parse, of the
transformed text, and the map that leads back to the file.

A unit-test run whose transforms only strip types or JSX has nothing that
reads syntax, and can skip both. Set `placement: 'before-transforms'` and the
probes go into the file as read, ahead of every transform: one parse, no map
asked for, and no refusal for a transform that left none. The recorded regions
are the same, since they were always cut from the file.

```ts
withTestSelection(config, { placement: 'before-transforms' });
```

The option has one name and one meaning on every seam that places probes: the
Vitest, Jest and Rstest `withTestSelection`, `testSelectionProbes` and
`testSelectionRule`. Nothing detects a syntax-reading compiler for you: React
Compiler runs inside another plugin's Babel options, and each bundler names
Compiled's step differently, so a check would miss as often as it caught. With a
compiler like that in the run, the compiler reads the probes too, and its output
changes or its extractor stops: keep the default.

### Record only what each test file loaded

`mode: 'loads'` records which files each test file loaded, and nothing inside
them. No module is cut into regions or probed: each one runs with one line
added after its own text, which tells the run it loaded. A change to a file
then selects every test file that loaded it, whatever the change and whichever
line it touched.

```ts
withTestSelection(config, { mode: 'loads' });
```

A module is marked as it loads, before any of its file's cases opens, so the
record keeps one entry per test file and no cases: `continuations`, `cadence`
and stories do not apply to it. The mark is one line after the module's own
text, `globalThis.__VA__.m("<id>");`, and it imports nothing: a runner seam
installs `__VA__` in its setup, and a bundle seam adds the import of the page's
collector, as it does under every recipe. Nothing is parsed or probed, so the
run pays one call per module evaluated: on this repository's unit suite, 925
test files that take 66.8 s, `'loads'` adds 1.9 s, and the
marks are half a second of it. Under the default `placement` the mark is
added after your transforms, so every transform in the run reads your code as
you wrote it. Choose it when a test file is the grain you select at, or when a
transform in the run cannot take probes.

A page reused between stories or test files evaluates a module once, so each
drain leaves what the page already holds for the next one: every subject on the
page is recorded as loading it. The mark runs when the module's text has run to
its end, so two loads go unrecorded: a CommonJS module that returns from its top
level before the end, and a file the runner loads without a transform, such as
JSON under Jest. A change to either selects no test file through that file.

## Record Jest journeys without selecting tests

`withJourneyCoverage` records the source regions entered by each named Jest
test. Jest seals the journals when its run ends and neither reads nor writes a
test-selection snapshot. A separate command folds those journals into the
artifact after Jest has reported whether the tests passed.

Install the CLI beside Sense for that post-run command:

```bash
npm install --save-dev @variance-authority/sense @variance-authority/cli
```

```js
// jest.config.mjs
import { withJourneyCoverage } from '@variance-authority/sense/jest';

export default withJourneyCoverage(
  {
    testEnvironment: 'jsdom',
    transform: { '\\.[jt]sx?$': '@swc/jest' },
  },
  { journeyFile: '.variance-authority/journeys.bin' },
);
```

`journeyFile` is required. Finalize it in a CI step that runs after the Jest step
whether Jest passed or failed:

```bash
yarn exec variance journeys finalize .variance-authority/journeys.bin
```

Until that command succeeds, the journals and their manifest remain in
`.variance-authority/journeys.bin.pending`. A failed finalization leaves them
there for another attempt. A successful one writes the artifact and removes the
pending directory.

Give every CI shard a different path and publish each finalized file
independently. The other options are `root`, `preconditions`, `mode`, and
`continuations`; they have the same meanings as on the selection seam below,
except that `withJourneyCoverage` refuses no entry in `preconditions`.

After downloading the artifacts, assemble them locally. The native fold reads
the interned sets directly rather than expanding one JavaScript object per test
and region. Assembly is order-independent, deduplicates a repeated test
identity, and refuses artifacts whose region inventories disagree.

```bash
yarn exec variance journeys stitch \
  shard-0.bin shard-1.bin shard-2.bin \
  --into journeys.bin
```

`variance select --execution journeys.bin` answers a patch from that file. To
do the same from code, pass the changed lines to `narrowByJourneys`, and pass
`read` from `readJourneyChange(diff, before, { root, relations })`, where
`before` returns the text the patch was written against. A journey file carries
no source text, so without `read` a line is charged as `covering --line`
charges it: to the region it falls in, and to the region around it when the
line opens a branch or a function. A comment above a function falls in the
module's own region, which every file that imports the module ran. With `read`,
a file whose change runs nothing charges nothing, and a file whose load-time
behaviour did not change charges only the functions its lines charge.

### Follow a Jest case into a service it calls

A case that calls a service over HTTP runs code in another process, and that
code is invisible to the case's own record. Change a branch in the service and
nothing selects the case that exercised it. The join has to happen somewhere,
and while Jest is still running is the wrong place: shards finish at different
times, and a service answers several cases at once.

So the service writes what it ran to files, keyed by an id the case put on
the request, and the finalize step joins them after the run. Nothing goes over
the network during the run, and nothing waits for the service.

The case hands the id over itself. Nothing touches your requests:

```ts
import { journeyCookie } from '@variance-authority/sense/case-journey';

const response = await fetch(`${service}/quote?currency=eur`, {
  headers: { cookie: journeyCookie() },
});
```

`journeyCookie()` returns `variance-authority-journey=<id>`. The id is minted
the first time the running case calls it, and later calls in the same case get
the same one. `caseJourney()` returns the bare id if you carry it some other
way, such as trace baggage. Outside a case, both return nothing.

If your application already runs Sentry or OpenTelemetry, the id is the trace
id and your tracing carries it through every hop. Hand the SDK over from a
module that initializes it and exports it, and leave the requests alone:

```js
// test/trace.cjs
const Sentry = require('@sentry/node');
const { sentry } = require('@variance-authority/sense/case-journey');

Sentry.init({ dsn: process.env.SENTRY_DSN });
module.exports = sentry(Sentry);
```

Name that module as `withJourneyCoverage`'s `trace`: `trace: './test/trace.cjs'`. With
OpenTelemetry, register your provider and export
`openTelemetry(require('@opentelemetry/api'))`. Jest requires the module once
per worker, outside every test file's sandbox, and your `testEnvironment`, a
test file's `@jest-environment` and your `runtime` still run. A setup file runs again in each test file. An SDK hooks `fetch` for
the whole process, so a second initialization leaves the first file's hooks
sending its trace from the next file's cases.

Each case then runs inside a trace whose id is its journey, and the service is
configured with the same SDK: `collectJourneys({ head: 'pricing', parts, trace:
sentry(Sentry) })`. It reads the journey from the trace wherever a request did
not name one.

The service wraps its requests with `collectJourneys`, as in
[the next section](#follow-one-execution-into-a-service), and adds `parts`:

```ts
const journeys = collectJourneys({ head: 'pricing', parts: '/tmp/va-parts' });
```

`parts` defaults to `VARIANCE_AUTHORITY_PARTS`. With it set, each process
appends frames to its own file in that directory: one frame per journey as its
scope settles, plus one frame for what ran outside any journey (startup, a
request with no cookie). If the process is killed mid-write, the fold reads past
the torn last frame. Then tell the Jest seam where the parts are:

```js
withJourneyCoverage(config, {
  journeyFile: '.variance-authority/journeys.bin',
  parts: ['/tmp/va-parts'],
});
```

Each module in a part names its repository-relative file and a digest of the
text the service's build placed probes on. The fold reads that file from your
checkout and cuts it into regions again, so the service's build writes nothing
for the run to read.

A journey's frame is charged to the case that minted the id and to no other. The
no-journey frame is charged to every case the same file served. A shared
service's startup is every caller's, so a change to it selects every file that
called it. A case that called the service without its cookie is not charged at
all, because nothing names it. Under a tracer, a trace no case started (a
`beforeAll` call, a background job) is charged the same way as the no-journey
frame.

A runtime with no host filesystem, such as a Cloudflare Worker, sends its parts
to an address instead. Start a receiver on the host before the service, and
point `parts` at it:

```js
import { receiveParts } from '@variance-authority/sense/journey';

const receiver = await receiveParts('/tmp/va-parts', { port: 5198 });
// VARIANCE_AUTHORITY_PARTS=http://127.0.0.1:5198 in the service's environment
await receiver.close();
```

Each journey's frame is sent before the promise its scope returned settles, so
a runtime that ends a request's work with its response still delivers it. A
receiver that is gone loses that part, never the request.

A bundle evaluates every module before any of its own code can install a head,
so ask the build to install it first. With `journeys` set, as in
`testSelectionProbes({ label: 'workers', journeys: true })`, the collector
imports `@variance-authority/sense/journey` and installs the head under
`label`. Each entry's own `collectJourneys()` then
returns that head:

```js
const journeys = collectJourneys();

export default {
  fetch: (request, env, context) =>
    journeys.enter(request.headers.get('cookie') ?? undefined, () => handle(request, env, context)),
};
```

## Cut a Jest run down to a diff

Wrap the configuration once. Each `transform` entry is wrapped: your own
transformer — `@swc/jest`, `ts-jest`, `babel-jest`, any module with Jest's
transformer shape — compiles the file as Jest read it, on its own pattern with
its own options, and the probes go into what it wrote, where the map it returns
carries each region of your file. The map handed on to Jest is that map moved
past the probes, so a stack trace points where it did before. A transformer
that changes the text and returns no map is handed the probed text instead, as
nothing carries a region into what it wrote. It then transforms each such
module twice and reads the probes, and the run warns once for each such
transformer, naming it. Vite and Rspack stop the build there instead: the
wrapper calls your transformer itself and can hand it the probed text, while a
plugin or loader ahead of the probes has already run and cannot be asked again.
`setupFiles` keep their order and
gain the counter factory at the start; `setupFilesAfterEnv` gain the journal
writer at the end; reporters gain one at the end, and a configuration with no
reporters keeps Jest's default.

```js
// jest.config.mjs
import { withTestSelection } from '@variance-authority/sense/jest';

export default withTestSelection({
  testEnvironment: 'jsdom',
  transform: {
    '\\.[jt]sx?$': ['@swc/jest', { jsc: { parser: { syntax: 'typescript', tsx: true } } }],
  },
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
});
```

The second argument accepts `root`, `suite`, `coverageFile`, `preconditions`,
`unprobed`, `mode`, `placement`, `continuations`, `cadence`, and `selection`, with the meanings above.
With `placement: 'before-transforms'` the probes go into the file as Jest read
it, and your transformer compiles the probed text. Jest does not report which
config file it loaded, so name it in `before` in `variance.config.json`, and a
change to it runs the whole suite. `unprobed` is a list of
globs rather than a function, because Jest hands its transformer options as
data; relative globs resolve against `root`, and a glob
that opens with `!` keeps a module probed, as it does in `testMatch`. There is no `include`:
product source is every JavaScript and TypeScript module the configuration's
`testMatch` or `testRegex` does not name, less dependencies and built output that
is not [a library loaded from its build](#a-library-loaded-from-its-build). A
setup entry that names a package — `dotenv/config` — is left alone. A
configuration with `projects` is instrumented project by project, each keeping
its own transform and setup files, with one reporter for the run. Each test's
setup and environment files are read from the project Jest ran it under, so a
change to one project's setup file does not rerun another project's tests; a
project named by path rather than spelled inline is refused, because its
transform cannot be wrapped from here.

With `VARIANCE_AUTHORITY_SINCE` set, a Jest run skips files as
[a Vitest run does](#let-the-runner-skip-them). A run that found test files and
selected none of them passes. A run where no project found a test file has nothing
to select from, so it fails as Jest fails, and a `testMatch` that matches nothing
stays red. One project with no file beside another that found some is not that
failure, as it is not without the selection. `passWithNoTests` in your configuration
or on the command line passes that run, as it always did. `--testSequencer` on the
command line replaces the sequencer that tells the two apart, so Jest fails both,
and stderr says so. The files are removed in
Jest's `filter`, which runs before `--shard` and `--listTests`, so every shard
and the listing see the same list. A shard that selects needs
[the plan's reading](https://variance-authority.dev/docs/sharding#start-only-what-the-change-needs). A `filter` your configuration names runs
first, and the selection removes files from what it kept. `--filter` on the
command line replaces the configuration's filter, the selection included, with
yours, and `--skipFilter` turns filters off. Either one turns the selection
off, and stderr says which.

`withTestSelection` reads the object you pass it, before Jest resolves
anything. It reads the preset's `transform`, merges it with yours as Jest does
and wraps the result, so a preset such as `ts-jest` needs nothing copied, and a
`transform` you name keeps its patterns beside the preset's. Presets and
transformers load from an absolute `rootDir`, or from `root` when the object
names none. Jest reads a relative `rootDir` from the config file, whose directory
the wrap is never told, so the wrap looks in `root`, or else in that path from
the working directory. With the config file in another folder, write `rootDir`
as an absolute path, and a preset such as `ts-jest` still needs nothing copied.

The wrap stops at config load, naming the preset, in four cases. Under a relative
`rootDir`, a preset spelled as a path, starting with `.` or `<rootDir>`, stops it
whether it is there or not, because the file there may not be the one Jest runs,
and the fix is an absolute `rootDir` even when the two are the same folder. A bare
name it does not find there stops it because Jest may find that preset from the
config file. A preset Jest awaits, such as one with top-level await or one that
exports a promise, stops it because the wrap is synchronous. Any preset stops it
when `jest-resolve` is not reachable from that directory, even one with no
`transform`, because the wrap finds a preset through `jest-resolve`. A missing
preset under an absolute `rootDir`, or under none, is Jest's to report.

A preset's setup files and environment are read from the configuration Jest
resolved, so a local preset's files are preconditions without being named. An
async configuration is yours to await: wrap the object it returns.

```js
// jest.config.mjs
import { withTestSelection } from '@variance-authority/sense/jest';
import buildConfig from './jest.base.mjs';

export default async () =>
  withTestSelection(await buildConfig(), { preconditions: ['jest.config.mjs', 'jest.base.mjs'] });
```

Jest transforms inside the workers it forks and keeps the transformed text on
disk under a content key. The probes ride that cache, and nothing else is
written: each probe reports its file and a digest of the text it was placed on,
and the reporter cuts that file again from your checkout. Each test file writes
one journal from `afterAll`; nothing crosses the worker channel. Before it is
written, it is checked against Jest's module registry, `require.cache`. If your
test file evaluated a module whose probes ran and the journal does not name it,
the test file fails and the message names the module, because that journal would
select too little. A module your test evaluates outside the registry, through
`jest.resetModules`, `jest.isolateModules` or an automock, is still recorded; the
registry just no longer lists it, so it is not checked.

A Jest worker runs many test files, and each of them loads modules with probes
in them, so a recorded run needs more memory per worker than a plain one while
its wall clock stays close. If a recorded run starts to time out where the plain
one does not, compare peak memory first. Under Jest 30 on Node 24 or newer, run
with `NODE_OPTIONS=--no-async-context-frame` before anything else: with Node's
default `AsyncLocalStorage`, Jest 30 keeps the memory of each finished test file
until the worker's heap is close to its limit, with or without the recorder, and
the flag releases it. Then lower `maxWorkers` or set `workerIdleMemoryLimit` so
Jest restarts a worker once it passes that size.

The record keeps each case's attempts as Jest reports them: how the last one
ended, and each earlier one `failed`, the only end a retry follows. Jest cannot
end a case it is running as skipped, so no Jest attempt reads `skipped`, and a
case declared with `it.skip` never ran, so the record holds no row for it.

Asking for the skip list yourself is the same call as for Vitest. `narrowByExecution` returns paths
relative to the checkout, whatever `rootDir` is set to, and each remaining path
is a pattern Jest accepts on its command line — `jest test/alpha.case.ts
test/beta.case.ts`. The snapshot is one file, so a repository whose unit tests
run under Jest and whose pages are driven by Playwright selects from one index.

To assemble a Jest configuration by hand instead, `withTestSelection` names four
modules by path, and you can name them yourself:
`@variance-authority/sense/jest-transform`,
`@variance-authority/sense/jest-globals`,
`@variance-authority/sense/jest-setup`, and
`@variance-authority/sense/jest-reporter`.

### Place the probes from your own Rust transform

Wrapped as above, the probes go into what your transformer wrote.
When that transformer is your own Rust — over swc, oxc or anything else — it can
place them itself, inside its own pipeline. The package ships the instrumenter
as a Rust crate, the code its own addon runs, so a project that installed sense
already has the version its runtime reads:

```toml
# Cargo.toml
[dependencies]
variance-sense-instrument = { path = "node_modules/@variance-authority/sense/native/instrument" }
```

Your transformer declares the recipe it was built with, and the wrapper then
hands it each module as Jest read it, with `options.senseProbes` saying where
the probes go:

```js
// transformer.cjs, around your addon
const native = require('./transform.node');

module.exports = {
  senseRecipe: (mode) => native.senseRecipe(mode),
  process: (source, path, options) => ({ code: native.transform(source, path, options.senseProbes) }),
};
```

```rust
use variance_sense_instrument::{instrument, recipe, Mode};

/// `options.senseProbes`, as your binding hands it over.
pub struct SenseProbes {
    pub file: String,
    pub module: String,
    pub mode: String,
}

fn sense_recipe(mode: &str) -> String {
    recipe(if mode == "entries" { Mode::Entries } else { Mode::Presence })
}

fn with_probes(source: String, probes: Option<SenseProbes>) -> String {
    let Some(p) = probes else { return source };
    let mode = if p.mode == "entries" { Mode::Entries } else { Mode::Presence };
    instrument(&source, &p.file, &p.module, mode).map_or(source, |done| done.code)
}
```

Run `instrument` before your own parse: every probe stays on its line, and the
text stays the language it was. `senseProbes` is absent for a test file, a file
outside product source and a file Jest loads before the collector exists, and
`instrument` returns nothing for a text it cannot parse; either way the module
runs without probes. A module `unprobed` names reaches your transformer without
`senseProbes` too, already carrying the wrapper's mark at the end of its text.
The wrapper compares `senseRecipe` with this package's recipe when Jest loads
it, and refuses one built from other sources of the crate, naming both; a
`senseRecipe` that answers nothing for the mode leaves the transformer a plain
one, and the probes go into what it wrote. A transformer that places the probes
itself does so as it compiles, so `placement` does not apply to it.
Under `mode: 'loads'` the wrapper never asks for `senseRecipe` and hands no
`senseProbes`: every module reaches your transformer as Jest read it and leaves
with the wrapper's mark after what your transformer wrote.

## Cut an Rstest run down to a diff

Rstest builds the suite with Rspack and runs what it built, so the recording
half is a loader rather than a plugin. The wrapper adds the pieces that record
the run.

- The rule is appended to `tools.rspack` rather than replacing it.
- `setupFiles` gain the counter factory at the start.
- For `globalSetup`, the wrapper installs the collector before the setup runs
  and records the checkout modules it observes as preconditions of that
  configuration's tests.
- `reporters` gain one at the end.

```ts
// rstest.config.ts
import { defineConfig } from '@rstest/core';
import { withTestSelection } from '@variance-authority/sense/rstest';

export default defineConfig(withTestSelection({
  globals: true,
  setupFiles: ['./test/setup.ts'],
}));
```

The second argument accepts `root`, `suite`, `coverageFile`, `include`,
`unprobed`, `preconditions`, `mode`, `placement`, `continuations`, `cadence`, and `selection`, with the meanings above. Rstest
does not report which config file it loaded, so name it in `preconditions`. The
regions are cut from the text you wrote, so the lines a record carries are the
ones you edited, and a second loader at `enforce: 'post'` writes the probes into
what SWC and your loaders wrote, where their map carries each region. A loader
of yours that rewrites a file is handed the map so far and returns it composed
with its own. A file that reaches the second loader with no map stops the run,
naming the file: leave Rspack's `devtool` writing source maps, as Rstest sets
it. With `placement: 'before-transforms'` the first loader writes the probes
itself and the second passes each file through.

Recording per case needs nothing from the configuration. Rstest has no runner option, so
the per-case bracket goes around `it` and `test` themselves — on the realm when
`globals: true` puts them there, and on `globalThis['@rstest/core']`, which is
where Rstest assigns its API and what Rspack compiles an import of that external
to. A suite that imports its registrars and a suite that takes the injected ones
are recorded the same way, and a suite that mixes the two is too.

A configuration with `projects` describes the run rather than a suite: wrap each
project *and* keep one wrap at the root, the same shape a Vitest `projects`
layout needs. A project that sets `name` keeps its setup files and
`preconditions` for its own tests. A project Rstest names by default is named
after the wrap has run, so its files are preconditions of every test. An entry
that cannot be read is refused before any test once a wrapped project, or an
unwrapped one written inline in `projects`, has a test file in the run. A run of
nothing but an unwrapped project named by a path gives the seam nothing to refuse
from, so its tests run and the run fails when they end, and `rstest merge-reports`
fails the same way, for an entry a merged test rests on. Neither writes a record
without that entry. A project named by a path and not wrapped itself records no
coverage: wrap it to have its tests recorded.

`VARIANCE_AUTHORITY_SINCE` and `VARIANCE_AUTHORITY_AT_DISTANCE` read as in
[Let the runner skip them](#let-the-runner-skip-them): the wrap adds the files
the selection skips to the project's `exclude` before Rstest plans its entries,
and stderr shows the same `selected` line first. A selection that keeps no file
runs none and passes. Under `projects`, each wrapped project selects from its
own files and prints its own line. The variables read there read the same way;
`--shard` divides the kept files as Rstest divides any, not by recorded time, and
needs [the plan's reading](https://variance-authority.dev/docs/sharding#start-only-what-the-change-needs);
watch mode does not select. A kept file runs whole, so
`VARIANCE_AUTHORITY_GRAIN=case` fails the run rather than run more than it
asked for.

A `--reporter` on the command line replaces the seam's reporter, which is the
one that refuses and records. Such a run, and such a `rstest merge-reports`,
writes no record, refuses nothing and does not say so. Vitest does the same in a
run with no wrapped project.

To assemble a configuration by hand instead, `withTestSelection` names two
loaders by path, and you can name them yourself:
`@variance-authority/sense/rstest-loader` with `enforce: 'pre'`, and
`@variance-authority/sense/rstest-after-loader` with `enforce: 'post'`. A
configuration that names the first and not the second fails when the run ends,
naming each file that never reached the second loader.

## Record and select a `node:test` suite

`@variance-authority/sense/node-test` is the runner above, written for
`node:test`. `runNodeTest({ files })` runs the files with `node:test`'s own
`run()`, one process per file, records each case under its `describe` path, and
reads `VARIANCE_AUTHORITY_SINCE`: a file the record proves the diff did not
reach is not started, and the run prints `selected N of M`. The files start in [an order
worked out from the recorded times](https://variance-authority.dev/docs/sharding#what-order-a-shard-starts-its-files-in).
It takes the options
`startRecording` takes. [Record and select tests under
`node:test`](https://variance-authority.dev/docs/node-test) walks through it, and
says why Bun's `bun test` is not recorded.

## Record a runner this package has no seam for

The Vitest, Jest and Rstest seams are configuration, because each of those
runners names three places in its configuration: where source is transformed,
where a test file starts and ends, and where the run ends. Any other runner has
the same three places, including a harness you wrote yourself, but only its
author knows where they are. So `@variance-authority/sense/runner` gives you a
function to call from each one. The snapshot they write is the one every seam
writes, and `variance select` and `selectTestFiles` read it without knowing
which runner made it.

Here is a complete runner that forks one process per test file. A file passes
when its process exits with 0:

```js
// run.mjs: the process that starts the run
import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { startRecording } from '@variance-authority/sense/runner';

const execute = promisify(execFile);
const files = ['test/alpha.case.mjs', 'test/beta.case.mjs'].map((file) => resolve(file));

const recording = startRecording({ preconditions: ['run.mjs', 'worker.mjs'] });
const finished = [];
for (const file of files) {
  const complete = await execute(process.execPath, ['worker.mjs', file]).then(() => true, () => false);
  finished.push({ file, complete });
}
await recording.finish(finished);
```

```js
// worker.mjs: the process that runs one test file
import { observeTestFile, registerRecording } from '@variance-authority/sense/runner';

registerRecording();

const file = process.argv[2];
const observer = observeTestFile(file);
const cases = [];
globalThis.test = (name, body) => cases.push({ name, body });
await import(file);

let failed = false;
for (const { name, body } of cases) {
  try {
    await (observer ? observer.case(name, body) : body());
  } catch (error) {
    failed = true;
    console.error(name, error);
  }
}
observer?.finish();
process.exitCode = failed ? 1 : 0;
```

Each function has one place in your runner:

- **`startRecording` goes in the process that starts the run.** It takes
  `root`, `suite`, `coverageFile`, `preconditions`, `mode`,
  `continuations` and `cadence`, with the meanings they have on the Vitest
  seam, except that a relative entry in `preconditions` resolves against the
  working directory, and `startRecording` refuses no entry. Name your
  runner's own files and configuration in `preconditions`: nothing loads them
  through a transform, so nothing else records that a test's outcome depends
  on them. The call sets `VARIANCE_AUTHORITY_RECORDING`, which every child
  process and worker thread inherits. If your runner builds a child's
  environment from nothing, spread `recording.env` into it.
  Under `VARIANCE_AUTHORITY_STORY=1` it also carries where
  [each case's story](https://variance-authority.dev/docs/test-stories) goes.
- **`recording.finish` goes where your runner has each file's result.** A
  file is `complete` when every case in it ran to the end and passed, or was
  skipped. A file that failed, errored or stopped early recorded only part of
  what it would have, so the snapshot keeps it as evidence that selects it and
  never as a reach that excludes it.
- **`registerRecording` goes in every process that loads product source,**
  before it loads any. It instruments what Node evaluates through its own
  module hooks: ES modules, CommonJS, TypeScript that Node strips itself, and
  whatever a loader registered before it hands on. It needs Node 22.15 or
  newer. `include` narrows which files count as product source; the default
  is JavaScript and TypeScript inside the checkout, without test files,
  dependencies or built output. Built output whose map names an included source
  is recorded under that source, as on every seam. `unprobed` names the ones a
  probe cannot sit in, as it does on the Vitest seam.
  It also cuts the test file being observed, statement by statement, so each
  case records [which of its lines reached each region](#record-which-test-line-reached-a-region).
- **`instrumentModule` replaces it if your runner already transforms
  source.** Call it last, on the JavaScript about to run, with the `map` from
  the file on disk when an earlier step moved lines. Records then name the
  lines you edited, not the lines the transform emitted. Run each test file
  through `cutTestFile` the same way: it leaves every line where it was and
  carries an inline map for the columns it moved.
- **`observeTestFile` goes around each test file,** in the process that runs
  it, before that process loads the file. Run each case through
  `observer.case(name, body)`, where `name` is the declaration path, such as
  `['Checkout', 'applies a coupon']`. The case index records it as
  `test/checkout.test.js > Checkout > applies a coupon`. Anything that runs
  before the first case is credited to the whole file: its imports, its top
  level and the hooks your runner ran first. Call `observer.finish()` after
  the last case.

A process observes one test file at a time, because a probe writes to the
file observed at the moment it fires. Opening a second observer before the
first one's `finish` throws. A runner that loads every file before it runs
any case has no moment when only one file is running. Give it one: run each
file in its own process, or load and run files one after another.

Outside a recording, the functions do nothing. `observeTestFile` and
`registerRecording` return `undefined`, and `instrumentModule` returns the code
it was given. So the runner above runs your suite unchanged when no recording is
open.

If a file ran a module that no transform wrote a record for, the snapshot keeps
that file as incomplete. If no transform wrote anything at all, `finish` prints
that and names where to look.

## Record what a driven page executed

A Storybook preview or a Playwright-driven application is built by one process
and driven by another, so the two halves are written down separately and joined
by the driver. `testSelectionProbes()` instruments product source in your own
build; the page counts crossings; and `recordExecution` merges the drained
journals into the same snapshot the Vitest seam writes. Same probes, same
ordinals, same file.

```ts
// vite.config.ts
import { testSelectionProbes } from '@variance-authority/sense/journal';

export default {
  plugins: [testSelectionProbes({ root: process.cwd() })],
};
```

`testSelectionProbes` also takes `include`, which decides which transformed
modules are product source, `mode`, `placement`, which at `'before-transforms'`
runs it at `enforce: 'pre'` and places the probes in the file as read
([above](#place-the-probes-ahead-of-your-transforms)), and `journeys` with `label`, which install
a journey head for a service bundle under that name (`build` by default).
Under a Vite dev server the probed app is recorded both where it loads in the
browser and where the server renders it. On Vite 5, an app the dev server
renders on the server under a `base` other than `/` needs
`placement: 'before-transforms'`.

`testSelectionProbes` runs at `enforce: 'post'`, after your transforms, so a
compiler that reads the syntax it compiles, such as a CSS-in-JS
extractor or React Compiler, reads the text it reads without recording and
compiles the same output. The probes are placed through the transforms'
combined map, so under a `vite build` that writes no source map, the default,
`testSelectionProbes` turns maps on for the transforms, as `hidden`, and takes
the map of each chunk and asset back out of the bundle: the build writes what it
wrote without the probes, and a `.map` file another plugin emits stays. The regions are still the file's own:
each module is cut from the file on disk, named after it, digested as its text
and placed on its lines, and the probes are written into the transformed text
where the transforms' combined map carries each region. Code a compiler wrote
that the map carries to no region gets no probe, so a decorator helper or a
generated constructor is never recorded. A plugin of yours whose `transform`
is ordered `post`, `transform: { order: 'post', handler }`, and listed after
`testSelectionProbes` would run after the probes and read them, so the run
stops when the configuration resolves and names it: list it before the probes,
or set `placement: 'before-transforms'`. A plain `transform` at
`enforce: 'post'` runs ahead of the probes wherever it is listed.

Where the transforms ahead of the probes rewrote a file and left no map back to
it, or left a region of it with no code the map carries back, the build stops
and names the file and the region. A `load` hook counts as a transform: one that
returned rewritten text with no map is named the same way, under a build and a
dev server alike. A map that names the file but carries a text for it that is
not the file on disk, on a line a region other than the module's sits on, is
refused, and so is an empty map returned with rewritten code where the file has
more than one region. Two texts returned with an empty map are recorded instead,
because they hold none of the file's functions. The references a React Server
Components build leaves in place of a `"use client"` module enter the module's
region alone, and its functions are recorded by the build that runs them. Text
with no function or branch in it, such as the imports that build reads first or
a reference to a server action, is recorded as the file loaded. Text the transforms
wrote from a file the instrumenter can parse, that it cannot, stops the build
too. An import of a variant of a file, such as a single-file component's
`?vue&type=script`, is placed where its map leads back to the file; where none
does, as for `?url`, it is recorded as the file loaded, so an edit anywhere in the
file selects every test that imported the variant. An import of the file's text as
a string, such as `?raw`, runs none of its code. An edit anywhere in the file
selects every test that loaded the text, which in a build is every test of a
page that evaluated it, and a test that ran the file's code is still selected by
the regions it ran. A region a compiler folded into
a neighbour, such as a style function inlined into its component, is carried by
the code the map attributes it to: the code in front of it, inside a region
that encloses it.

A region can be recorded as running when it did not, never the other way
round. A region the map gives no code of its own is fired where the function
holding the code in front of it is entered, past any function a compiler wrote
around that code, and a branch you wrote inside a compiler's cache branch fires
at the code around the compiler's. A compiler's map may name a function's closing brace as the end of its
last statement; React Compiler's does, so the code after an early `return` is
recorded on every call, and an edit to it selects the tests that returned early
too.

### A build Rspack or webpack bundles

An application Rspack or webpack bundles takes the probes as a rule rather
than a plugin. `testSelectionRule()` returns
one `module.rules` entry, in the shape both read:

```js
// rspack.config.mjs, or webpack.config.mjs
import { testSelectionRule } from '@variance-authority/sense/journal';

export default {
  module: { rules: [testSelectionRule({ root: process.cwd() }), ...yourRules] },
};
```

It takes `root`, `include`, `mode` and `placement`, as `testSelectionProbes`
does; at `'before-transforms'` the rule runs at `enforce: 'pre'`. Its
loader, `@variance-authority/sense/probes-loader`, which the rule names for you,
runs at `enforce: 'post'`, after SWC, Babel and every loader you
configured, so a compiler that reads syntax, such as Compiled's
loader, reads your file without probes in it. Loaders of one `enforce` run right
to left, so list the rule first: a `post` loader of yours listed ahead of it
runs after the probes and reads them. Under `'before-transforms'`, list it last.
With the default `include`, the rule excludes `node_modules`, and Rspack never
hands it a package's file. The regions are the file's on
disk, placed where the map your loaders handed on says each one went. Leave
`devtool` writing source maps: a module that arrives with no map stops the
build and names the file. Each probed module takes the page collector without
moving a line, and its `"use client"` or `"use strict"` stays first: a module
ends with an `import`, which is hoisted, and a CommonJS script, which an
`import` would turn into a module, takes a `require` after its directives. A
file the instrumenter cannot parse, such as one with Flow annotations, is
recorded as loaded rather than probed, and takes the collector the same way:
an `import` where what your loaders wrote is a module, a `require` otherwise. A
module with no file on disk, such as a
builder's virtual entry, is not probed.

`include`, where you give one, is the rule's own condition: Rspack and webpack
ask it of each file in the process that built the configuration, and the
loader probes what the rule hands it, in a worker as well, such as under
`thread-loader` or Rspack's parallel loaders. It is asked of the file the
bundler reads, so a package's built file it takes is named by the sources
its map lists, and one it refuses is not probed at all.

In a Storybook, list `@variance-authority/storybook-collector` in `addons`
instead: it adds this rule under Rspack or webpack, and `testSelectionProbes`
under Vite.

### A library loaded from its build

A workspace library your application imports through its `tsc` build is
recorded under its source. When a module ends in a `//# sourceMappingURL=`
comment naming a sibling map, that map names exactly one source outside
`node_modules`, and `include` accepts that source, the module is recorded as
the source, on the source's lines: `ui/dist/Button.js` counts as
`ui/src/Button.ts`. Its regions are the ones the source's own text cuts into,
whether a run loaded the build, the source or both, so two shards that loaded
different ones record the file alike. Anything else is recorded under its own
name, if `include` accepts that: an inline map, a bundle's map of many
sources, a map or source that cannot be read. A Vite dev server and `vite build` decide alike, and so do
the Vitest, Jest and Rstest seams. Under a dev server, Vitest and Rstest, a
module that names its own map is probed before your transforms: they compose
that map, so what they hand back maps to its sources rather than to the file. A
`vite build` and Jest probe it after them, like any other module, where the
transforms' map leads back to the file; a Jest transformer that composed the
build's map instead has the file probed before it, without a warning.
`registerRecording` probes the JavaScript Node evaluates the same way. On every
seam, a map that embeds its source text, as TypeScript's `inlineSources` writes
it, must embed the text the source holds now: a build of an older text is not
read through its map, and is recorded under its own name only where `include`
accepts it.

A module reports the id it was instrumented under: its repository-relative path
and a digest of the text the regions were cut from, `src/cart/total.ts@<digest>`.
The build writes nothing else down. `recordExecution` reads that file from your
checkout and cuts it into regions again, the same cut the transform made, so a
preview built yesterday and driven today is joined against the checkout as it
is today. A file whose text no longer matches the digest is recorded as not
instrumented, so a change to it selects every subject that ran it. A file that
is gone is left out, and the subjects that ran it are recorded incomplete, so
the next run selects them. Nothing allocates an id and no build has to have
ended for it to mean something.

Three sibling packages do the draining for you, and each installs separately:

```bash
npm install --save-dev @variance-authority/storybook-collector
npm install --save-dev @variance-authority/route-collector
npm install --save-dev @variance-authority/playwright-test @playwright/test
```

- [`@variance-authority/storybook-collector`](https://variance-authority.dev/reference/packages/storybook-collector)
  records with `tests: true`. A story is its own owner, because it shows one
  story at a time. It declares no Storybook version and drives the built preview
  through Playwright.
- [`@variance-authority/route-collector`](https://variance-authority.dev/reference/packages/route-collector)
  records with `tests`. A page is its own owner: what its browser ran, what
  each head in `heads` rendered for it under its journey, and the files its
  root names in `data-variance-reads`.
- [`@variance-authority/playwright-test`](https://variance-authority.dev/reference/packages/playwright-test)
  records with the `varianceExecution` fixture option, or `tests` on
  `createVariance`. It requires `@playwright/test >=1.55 <2`. Every observation
  in one spec file joins that file, because the runner's unit of execution is
  the file.

The two collectors keep one row per subject through `createSubjectRecorder`,
exported from `@variance-authority/sense/journal` for a driver of your own:
`join` mints a subject's journey as the cookies its browser carries, `note`
closes its window with what it read, and `close` stitches every head's reports
and records the run once. `driveJourneys`, which all three use, is the journey
half alone: it listens for the heads' reports, mints, and waits for every
request a subject started to settle.

To drive it yourself: evaluate `executionCollectorSource()` in the page if the
build does not hoist it, install `claimPageSource()` to run before the page
where the application may call `reportPage`, which would otherwise drain what
you read, call `drainExecution(page)` to close one **subject**'s
window — one named UI state you asked for and can ask for again, such as
`cart/empty` — and hand the journals to `recordExecution`. It takes the same
`root`, plus `cacheRoot`, `suite`, `coverageFile` and `subjects`: one entry
per window the driver closed, each an `owner`, the drained `journal`, optional
`preconditions`, and `complete`, which is false for a subject that did not
finish and keeps it from ever justifying a skip. `commit` overrides where the
recording stands, which otherwise reads the checkout's `HEAD`. `checks` holds
which declared checks each case's attempts entered and the scope the run was
asked for, as the Playwright reporter records them for `variance ask not-run`;
it replaces what the record held, and absent, the record keeps none. `workers`
is how many workers the run ran its subjects in; the runs record names it with
the machine the run landed on, and absent, the machine names none.

Recording refuses in one direction only. Each of these records **nothing** and
prints why, costing the next run its full suite:

- a run none of whose reported modules is a file in the checkout
- a record from another probe recipe
- a page with no collector

Half a journal written as though it were whole is the failure that silently
skips a subject. Every region covered while a module was evaluating is
attributed to *every* subject the run drained: a module initializes once per
page, for whichever subject happened to be first. Concurrent workers merge under
a lock on the index file.

## Follow one execution into a service

Skip this unless your suite drives an application through its own API. A page
and a Vitest file are each one process, and the realm that executes is the realm
that is watched; a product that does not span processes has nothing to trace.

When it does, product source executes in a second process and nothing in the
page records it, so a change to a route handler runs every spec forever.
A server cannot simply be counted: it outlives every subject and answers several
at once, and draining at request boundaries does not rescue it — a streamed
response flushes after its handler returned, and a floating promise settles two
requests later.

So the key is a **journey**: one opaque id per execution of one subject, minted
by the driver, carried by a cookie, joined afterwards on the id alone. Each
participant reports what it covered under that id, and the subject's *name*
never leaves the driver.

The service wraps whatever it already has around a request:

```ts
import { collectJourneys } from '@variance-authority/sense/journey';

const journeys = collectJourneys({ head: 'api' });

export function handled<Result>(cookie: string | undefined, run: () => Result): Result {
  return journeys.enter(cookie, run);
}
```

`head` is the name this service reports under, the name a driver lists in
`heads`, and defaults to `VARIANCE_AUTHORITY_HEAD`; `enabled` defaults to whether
`VARIANCE_AUTHORITY_JOURNEYS` is set, so one `env` block configures a service
that names neither. `watcher` is the address of a watcher, defaults to
`VARIANCE_AUTHORITY_VANTAGE`, and is read only by an enabled head; an address
the head cannot report to is refused when it starts. Not enabled,
`collectJourneys` installs nothing and `enter`
is the identity, so the call above ships to production unconditionally.

`enter` takes the request's `Cookie` header;
[`@variance-authority/wire`](https://variance-authority.dev/reference/packages/wire)
handles where the account goes from there. Nothing in the head writes a file. A
request carrying no journey is one the run did not drive; its crossings join the
process's rather than the nearest subject's. With a watcher named, that request
is reported to the watcher as an execution of its own, which `variance ask ran`
lists. Handed `trace` as well, the head reports a request nothing wrapped in
`enter` under its trace id: one execution per trace, which is one per page view
where a browser SDK propagates its trace. A `trace` with neither a watcher nor
`parts` is refused when the head starts.

Started with `VARIANCE_AUTHORITY_STORY=1` as well, a head with a watcher tapes
each execution it reports there, and the account carries its story: the steps
it took and the arguments each function was handed, which `variance ask ran
--story` prints. It shows no local or module variable. Concurrent requests are
taped apart, by the journey each runs under. Each step is stamped with the
machine's own clock, so `--story` can say when it ran and how long it was until
the next recorded step. Without the variable nothing is taped. A page that calls `reportPage` tells its story the same way when its
build ran with the variable: the build plugin reads it and serves the
collector with the page's tape, and each execution is told, with the page's
own notes, once the page runs nothing more for it or leaves. The webpack and Rspack
rule carries the variable to its loader as the option `stories`, read as the
rule is made, so a bundler's cache keeps the two collectors apart.

A journey's scope ends when what the body returned *settles*, not when the body
returns, which is the only arrangement under which the code after an `await` is
attributed at all. That can be well after the response went out, so the head
reports a scope opened before the body runs and reports it settled when it
does. A
promise the body started and did not return still runs as its request, and what
it enters after the scope closed goes home as a scope of its own.
`flush` reports what has accumulated without ending anything; `close` restores
the global and reports the rest.

The driver mints the id and the driver joins the reports, because it is the only
participant that holds `journey -> subject`:

```ts
import { joinObservations, recordExecution } from '@variance-authority/sense/journal';
import {
  journeyReportFrom,
  mintJourney,
  stitchJourneys,
  unsettledScopes,
  type JourneyReport,
} from '@variance-authority/sense/journey';
import { listen } from '@variance-authority/wire/listen';

const reports: JourneyReport[] = [];
const wire = await listen();
wire.on('journeys', (journey, body) => {
  const report = journey === undefined ? undefined : journeyReportFrom(journey, body);
  if (report !== undefined) reports.push(report);
});

const owners = new Map<string, string>();
const journey = mintJourney(); // one per attempt: a flake and its retry are two
owners.set(journey, 'checkout.spec.ts');
// Drive the subject with `wire.addressFor(journey)` on the return cookie.

// A request can still be running after the subject finished. Wait for it, up to
// a bound you choose.
const deadline = Date.now() + 5_000;
while (unsettledScopes(reports).size > 0 && Date.now() < deadline) {
  await new Promise((resume) => setTimeout(resume, 10));
}
const stitched = stitchJourneys({ reports, heads: ['api'], owners });

await recordExecution({
  root: process.cwd(),
  subjects: joinObservations([...stitched.heads.values()]),
});
```

One `recordExecution` for the run, never one per head: two calls naming the same
subjects are two runs as far as the merge is concerned, and the second retires
what the first wrote. `joinObservations` folds the page's rows and every head's
into one row per owner. Each module a head reports names its file and the
digest of the text its probes were placed on, and `recordExecution` cuts that
file again from your checkout. A file whose text no longer matches is recorded
as not instrumented, so unknown widens where a guess would skip.

`stitchJourneys` takes `reports`, the `heads` this run declares, the `owners`
map, and two fields for the driver's own knowledge: `preconditions` and
`incomplete`, the subjects the runner already recorded as unfinished. Reports
for journeys no subject claimed are counted in `unclaimed` rather than
attributed — a health check is not a subject. `mintJourney` produces a UUID and
nothing else.

**A declared head must actually report.** A head is extra setup, and extra setup
can be forgotten, skipped in one CI job, or fail to start. *The head executed
nothing* and *the head was not watched* are the two states this cannot confuse,
so a declared head that reported nothing all run, one reporting a different
probe recipe, or one with a request still open when you stitch, sets `complete`
to false with a `because` you can print, and every
subject in the run is recorded incomplete — including the ones the page observed
perfectly. The crossings are still written and still queryable; what they lose is
the right to justify a skip, so `narrowByExecution` reports them under `entered`
and leaves `whole` empty. A run that was half-watched narrows nothing rather than
narrowing on the half that showed up.

## Run the near tests first

After a change to a shared module most of the recorded suite can be selected.
Distance answers which to run first: for each selected path, the shortest import
path from the change to it, counted only through the modules that test actually
covered.

```ts
import { distanceByExecution } from '@variance-authority/sense/selection';
import { indexFaces } from '@variance-authority/sense/case-said';
import { testCoverageFile } from '@variance-authority/sense/record-location';

// `relations` comes from the scan below; `diff` is the same unified diff.
const { narrowing, distances } = await distanceByExecution(
  testCoverageFile(process.cwd()),
  diff,
  { relations, faces: indexFaces(relations) },
);
```

An excerpt: `relations` and `diff` are the two values the samples above and
below produce. Without `relations` nothing can be placed. `knownAs` gives every
name one module goes by, so a built copy in the graph and a source file in the
record count as the same module. `faces` names where a unit's public entry point
is; without it, every file reads as its own entry point.

Restricting the walk to covered modules is what makes the number worth reading:
a shortest path over the graph alone can run through a module the test never
loaded — a helper behind a branch nobody took. `distanceFromView` is the same
reading over a snapshot you already opened, and `nearestFirst` is the comparison
both sort by. Both can return a test outside `narrowing.entered`: one the record
holds incomplete and the diff did not enter, placed by the shortest path it ran
to a changed file it loaded.

Each `TestDistance` has a `bearing`. Four of them include a hop count and two
do not:

- `precondition` — the change is the test's own source. Zero hops, and the only
  zero there is.
- `direct` and `transitive` — one hop and more, every hop landing on a module's
  public entry point.
- `reach-through` — a hop that landed inside a unit instead. The change
  travelled past an interface somebody wrote, and the fix is at the importing
  line rather than near the failure.
- `unexplained` — the change reached this test along no chain of imports it
  executed, with the rest of that run accounted for. A registry, a singleton, a
  patched prototype, a module-level assignment two files agree about and nothing
  declares.
- `unmeasured` — the graph could not answer. It sets `because`, naming the
  gap: a built artifact the scan does not read, a directory it was not pointed
  at, a file whose imports nothing could enumerate.

`reach-through` and `unexplained` are findings with an address, and neither
needs a red test to be worth reading. `unmeasured` is the opposite of a finding:
a walk that was never possible must not print as a walk that failed, or every
unscanned directory becomes an accusation. Pass `enumerated` — whether the graph
read what a file imports, which only the code that built the graph can record —
and a dead end there is reported as the hole it is.

A *unit* is a directory whose contents are meant to be reached through one file.
That is a convention rather than a fact about the filesystem, so you supply it.
`indexFaces` reads the one this repository and most others keep — a directory
with an `index` module — and `eitherFace` stacks your own provider in front of
it.

### Take one range of hop counts at a time

`atDistance` partitions the `TestDistance` values you give it. It does not
discover current test files and does not run them:

```ts
import { atDistance, distanceRange, remaining } from '@variance-authority/sense/narrowing';

// `distances` is the array `distanceByExecution` returned above.
const { from, to } = distanceRange('0-2') ?? { from: 0, to: Number.MAX_SAFE_INTEGER };
const running = atDistance(distances, from, to);
const later = remaining(distances, from, to);
```

The range is hop counts. `0-2` is every measured test no more than two imports
from the change: if the nearest test is five hops away it returns nothing, and
`3-` returns the rest. `distanceRange` reads `2`, `0-2`, and `3-` (*three and
beyond*, which is what a last leg needs and cannot spell in advance), and
returns nothing for anything else, so you report the typo rather than quietly
running one distance.

Start a near range at `0` rather than `1`. Zero is a distance and a common one
in an edit loop: a test whose own source you just changed.

A test nobody could place runs with the one range that holds the furthest hop
measured, or with the range that has no end when nothing was measured. So `0-2`
then `3-` runs every selected file exactly once, and no range nearer than the
furthest test is made expensive by everything nobody could place. A current test file that is not
represented in `distances` remains outside both arrays; keep it selected and
run it in your final leg.

`remaining` names which paths a range left behind. Every range covers less than
the snapshot selection, which already covers less than the suite: a green `0-2`
shows the nearest tests pass and is no evidence about four hops.
`groupByDistance` reports the whole reading as one group per hop count.

**Distance places a selection; it does not build a workload.** A runnable
workload has one more input: the current inventory from every test host. A
wrapped run has it: set `VARIANCE_AUTHORITY_AT_DISTANCE` beside
[`VARIANCE_AUTHORITY_SINCE`](#let-the-runner-skip-them) and the runner's own
inventory is that input. Calling the API yourself, compute
the skip list, subtract only that skip list from the current inventory, and keep
the host identity needed to dispatch every remaining path.

## Scan the checkout for the file graph

`updateSourceIndex` reads the checkout into its source index, following
resolvable module and stylesheet references, and `readPublishedSources` returns
one `FileRecord` per file: that file's resolved outgoing edges and content
digest. `sourcesWithin` keeps the records your directories hold and reach. Hand
those records to `@variance-authority/core`, which owns the graph and the
selection rules — a separate package, so install it too:

```bash
npm install --save-dev @variance-authority/sense @variance-authority/core
```

```ts
import { affectedBy, relationsOfFiles } from '@variance-authority/core/relate';
import {
  readPublishedSources,
  sourcesWithin,
  updateSourceIndex,
} from '@variance-authority/sense/published';

const root = process.cwd();
const update = await updateSourceIndex(root);
if (update.refused !== undefined) throw new Error(update.refused);
const records = sourcesWithin((await readPublishedSources(update.path)).records, root, ['src']);
const relations = relationsOfFiles(records);
const selection = affectedBy(relations, ['src/tokens.css']);

console.log(selection.components); // components that import the changed file, directly or through others
```

In a Git checkout, a bare import of a workspace member resolves through the member list with no install, and a bare import of anything else reaches only a file Git lists, so an install adds no edge. Outside a Git checkout, install dependencies to follow bare imports through `node_modules`. The pure readers in `@variance-authority/sense/read` take source
text and a file id. An alias declared only in a bundler's configuration, such as
webpack's or Vite's `resolve.alias`, is not read.

`sourcesWithin(records, root, dirs, before)` takes the directories to seed and,
in `before`, individual files the run rests on that nothing imports — a
`vitest.config.ts`, the setup it loads — so the harness and everything below it
become ordinary nodes; a path the index does not hold is skipped.

By default, a runtime import follows files and package manifests under
`source`, `import`, `require` and `default`. If a package request finds no target,
it can use `customConditions` from the checkout's root `tsconfig.json`, including
inherited conditions. If the package still has no target, a matching `paths`
entry in that same config can supply a runtime file. Type requests use the
project that owns the importing file. To give a project's mappings priority,
name it in `typescript.tsconfig` in the root `variance.config.json`.
`await tsconfigUse(directory)` lists every config the repository
holds, the ones that can govern that directory, and which ask for `paths`,
`baseUrl` or conditions.

`dirs` are seeds, not a hard boundary: an imported stylesheet outside `src`
still joins the graph. When a workspace package's `tsconfig` names both `outDir`
and `rootDir` and emits code, a target under `outDir` maps to the file under
`rootDir` it is emitted from, whether or not the package was built. A target no
repository file stands for — unmapped built output under an excluded directory
such as `dist/`, a path outside `root` — gives no file edge, and its specifier
stays under `unresolved`. An import of a package is recorded either way, as an
edge to a **package node** named the way the source imports it —
`@mui/material`, never a version and never a resolution — so a dependency bump
can be seeded by name. Which copy a resolver handed any
one importer is not recorded, because answering that means reproducing the
resolver, and a selector that guessed would skip on the guess.
[Read the install](#read-which-packages-the-install-changed) to find out
which names to seed.

A file over one megabyte is marked `unknown` rather than parsed, because a file
that size is nearly always generated output and a single one of them can cost a
scan hundreds of megabytes.

An unreadable or unresolved relative edge marks its file **unknown**:
`record.unknown` gives the reason — a parse error, a `require()` of a variable,
an `import()` of a computed string, a file over the cap, a language with
no reader. The graph keeps every edge the scan could read from that file and has
none for the one it could not, so a selection answers from what the source
states and nothing is added for the gap. The expression nobody could read is
answered by the recorded run: a [wrapped runner](#cut-a-vitest-run-down-to-a-diff)
sees the module load whatever named it. To list these files, filter the records:
`records.filter((record) => record.unknown !== undefined)`.

A bare specifier that resolves to nothing on disk is recorded as a package edge,
and its file is not marked `unknown`: the name is what a bump is seeded by, and
whether the package is installed here decides nothing about which files import
it.

### Keep repeated scans cheap

The source index keeps parses and resolved records between scans. One step
publishes it and every reader reads it, so a checkout pays for its diff once
rather than once per reader:

```ts
import {
  publishedSources,
  sourcesWithin,
  updateSourceIndex,
} from '@variance-authority/sense/published';
import { isCI } from 'ci-info';

// The step: absorb what changed since the last update, as one appended layer.
const update = await updateSourceIndex(process.cwd());
console.log(`${update.files} files, ${update.reread} read again`);

// A reader: open what was published and take the part its question needs.
const published = await publishedSources(process.cwd(), {
  ci: isCI,
  step: 'node scripts/index.mjs',
  announce: (line) => console.error(line),
});
const records = sourcesWithin(published.records, process.cwd(), ['src'], []);
```

`updateSourceIndex(root)` scans the whole checkout, whoever calls it, and reads
again only the files whose blob changed. Its result names the state it found
(`was`), the files it holds, and how many it read again (`reread`). Set
`packs` to `false` to read bytes from the working tree.
Pass `dirs` for an index that covers some directories of the checkout and what
they import, rather than all of it. An index that is missing, damaged or another
release's starts from the same index of another checkout of the repository, its
primary checkout's first, and reads only the files that differ from it; `from`
names that index. A record of it that holds a parse stands only where the
parse store that checkout fills, where this run would find it, holds the same
parse of the blob, so a file the other checkout edited without telling git is
read again. That store is read, never written, and a file resolved again
here takes its parse from it as from this checkout's own. The checkout records
that store beside its own, so `parseStoresFor` lists it after its own and its
primary checkout's, for later updates and for `variance ask grep`, which skips a
file its signatures rule out; checkouts sharing a cache that start from
different checkouts each keep theirs. When that checkout, or the primary
checkout, was itself started this way, the stores it started from are listed
after it. The publications beside that index, the code map, the dependency
lexicon and the questions, are copied beside the new one where it has none of
its own, so each one's next update keeps it, or updates it from what differs,
rather than making it again. The questions, which have no partial update, are
published again where the files differ. With no such index, it reads
every file, and the parse store is what a second checkout reuses. Pass
`fetch` to start from an index somebody else built, such as the one CI
published: it is asked as the update starts when the index is missing or
another release's, and places that index at the path it is given while the
checkout is listed. With `layer` true, as `variance index` passes and readers
do not, it is also asked over an index of this release that an update started
from a fetched one, with that index's path as its fourth argument, `held`:
`fetch` places an index only when the merge base moved, and the addon writes
the checkout's own part over it. What `fetch` returns names the base it was
layered over, which the update keeps beside the index, as
`sourceIndexLayered(path)` reads it, only once it started from the placed index;
an update that rebuilds or drops the index removes it. When another checkout's index of this release
opens for an update with none of its own, the update starts from that one,
aborts the `signal` it gave `fetch`, and does not wait for it.
The addon tries a fetched index after every other checkout's, and trusts a record
of it without the parse store wherever the tree names the record's digest: the
index keys a file git calls changed by the bytes it read, so an edit CI made
before indexing never matches a checkout's tree. The result names
whose it was as `fetched`, and the placed copy is removed.
`carriedSourceIndex(chain)` carries a chain from `sourceIndexChain` as bytes
that name its manifest and each segment's pieces of `SOURCE_INDEX_PIECE` bytes
by their SHA-256, the names of those pieces once in `pieces`, and `piece(name)`
to read one. `carriedSourceIndex(chain, SOURCE_INDEX_PIECE, 'zstd')` carries
each piece compressed, for a share that stores what it is sent as it is, and the
bytes say so to `placeSourceIndex`. A segment never changes under its digest, so
the names of its pieces are kept beside the chain, and a carry hashes only the
segments no carry before it hashed the same way. `placeSourceIndex(into, bytes, piece, held)` places such an index from
those bytes and a reader of each piece by name; no segment is held whole, and
one whose length or digest is not its own leaves nothing placed; a segment the
chain at `held` keeps under the same name, at the length the manifest names, is
linked from there, its digest trusted to its name, and none of its pieces is read; `fetchedSourceIndexPath(path)` names a place beside
`path` for one update to have it placed, another on every call, so a download an
update dropped without waiting removes only its own when it ends, and the next
update that fetches removes those of a process `processAlive(pid)` says has ended; and
`sourceIndexChain(path)` lists the files of one to publish. An `index` you name in the checkout's
own cache directory reads that store as the checkout's own index does. `progress` is told each step's name as it starts, the git listing
and then the read of what changed, and returns the function to call when that
step ends.

`readPublishedSources(path)` opens a published index and reads nothing from Git
or the disk beyond it. `publishedSources(root, options)` is the reader with a
policy for an index that is missing, damaged, or written in another format
version (`state: 'other-version'`, with the version in `written`): with
`ci: true` it throws `SourceIndexUnpublished`, whose message names `step`;
otherwise it updates once, calls `announce` with a line that says which of the
three it found, and reads. Pass your
runner's own answer for `ci` — the `ci-info` package is what Jest reads. A
whole index is returned as read, whatever the checkout did since it was
written. When you name the checkout's texts by the index, call
`updateSourceIndex` first, in CI too once the index is published, since one
published at another commit names that commit's texts; if that update fails, the index does not
describe the checkout, and a text it names is not known. To name a few files'
texts, `publishedNames(root, files, options)` reads the same policy off the
index's record rows of those files alone, and returns `names`, each file the
index names a text for with its git blob name; `readPublishedNames(path, files)`
is its reader without the policy.
`sourcesWithin` returns the records a scan seeded from `dirs` and `before` would
have produced, so a reader with a narrower question gets the narrower graph
without scanning.

Everything in the index is derived from the checkout: a missing, incomplete or
corrupt one costs a scan and cannot change what a scan finds.

`sourceIndexPath(root)` puts it beside the coverage snapshot under your cache
root, cached in CI the same way. `variance index` also keeps one parse store per
cache, keyed by a module's bytes and how they are read, so a directory or a
worktree does not parse again what another root in the same cache has read. A
parse of a tracked file is offered to other roots only when the bytes read are
the blob git named for it; the cache prune reclaims the parses no index names. See [the source index](https://variance-authority.dev/docs/source-index)
for the on-disk layout and the cache recipe. The parse section is keyed by
content digest; the record section additionally by the repository path layout
and resolution settings, because resolution can change while file bytes stay the
same.

`readPublishedSources(path)` also returns `indexed`: each file's parse with one
resolved target per request, in request order. Use it when a consumer needs to
follow named re-exports without resolving the same specifiers again. The values
are the index's own, so treat them as read-only.

## Read which packages the install changed

`@variance-authority/sense/lock` turns lockfile text into the two facts a
selector needs: which packages are not the packages that were there, and which
package rests on which. Text in, data out, no file system — you supply the two
revisions you want compared, and the git in that sentence is yours.

```ts
import { changedPackages, packageRelations, readLockfile } from '@variance-authority/sense/lock';

const before = readLockfile('yarn.lock', atBase);
const after = readLockfile('yarn.lock', atHead);

changedPackages(before, after); // ['jsdom', 'whatwg-url']
packageRelations(after);        // [['jest-environment-jsdom', 'jsdom'], …]
```

Feed `packageRelations` to the graph as `depends`, and the changed names to
the selector as seeds:

```ts
const relations = relationsOfFiles(records, { depends: packageRelations(after) });
const selection = affectedBy(relations, changedPackages(before, after));
```

A bump then reaches your code by the same backwards walk an edited file takes,
and stops at the files that import the thing: a transitive `jsdom` bump arrives
at whoever imports `jest-environment-jsdom`, and nowhere else. A `type` import
is not walked, so `import type { Theme } from '@mui/material'` selects nothing
on a `@mui/material` bump — the import is erased before anything runs.

`LOCKFILES` is the names to look for, in the order to look: a repository with
two has switched managers and not finished. `lockfilesNear(folder, has)` gives
those of the nearest folder, from that one up, where `has` finds any. `readLockfile` takes a path or a
bare name and reads its last segment. `packageNameOf` is the descriptor rule the
formats agree on, exported because a caller reading its own manifests needs the
same one.

**The lockfile is a source read at two revisions, never a changed path.** Those
are different readings and only one of them is useful. In a diff, a lockfile is
one of the most expensive paths there is: a workspace version bump rewrites
hundreds of its lines and moves no installed byte, so a selector that treats it
as a changed file repaints the whole suite for nothing. The difference between
two reads of it shows exactly what arrived. Drop the lockfile and every
`package.json` from your changed-file list once you have compared the two —
`package.json` is the request and the lockfile is the answer, and counting
either again reports the very thing it just explained a second time.

`readLockfile` throws `Unreadable` with a sentence naming what stopped it — a
format version this build does not read, a YAML construct it will not guess at.
Catch it and observe everything: a dependency bump is invisible without the
comparison, and invisible is the one thing a selector may not treat as *nothing
happened*. Nothing here reads `node_modules`, so pnpm's store and Yarn PnP cost
it nothing.

| reader | format |
|---|---|
| `yarn.lock` | Yarn classic (v1) and Yarn Berry (`__metadata.version` 4 through 8) |
| `pnpm-lock.yaml` | pnpm lockfile 9.x, with or without the environment document a pnpm that pins itself writes first |
| `package-lock.json`, `npm-shrinkwrap.json` | npm lockfile 2 and 3 |

Workspace entries are excluded by every reader. A workspace package is your own
source, and your own source arrives as changed files.

## Read a source file from your own Rust program

A Rust program that already holds a file's text can read its declarations and
its imports with the parser the scan uses, without Node and without the index.
The package ships that reader as a Rust crate, so a project that installed
sense has it in `node_modules`:

```toml
# Cargo.toml
[dependencies]
variance-sense-read = { path = "node_modules/@variance-authority/sense/native/read" }
```

```rust
use variance_sense_read::read_source;

fn main() {
    let source = "from shop import tax\n\ndef total(x):\n    return x + tax(x)\n";
    let read = read_source("cart.py", source).expect("a language the crate reads");
    for symbol in &read.symbols {
        println!("{} {} {}-{}", symbol.kind, symbol.name, symbol.line, symbol.end_line);
    }
    for request in &read.requests {
        println!("asks for {}", request.value);
    }
}
```

The name picks the language by its extension: JavaScript and TypeScript, CSS,
Sass and Less, Python, Rust, Java, Kotlin and Swift, and the script and style
blocks of a `.vue` or `.svelte` file. For any other name
`read_source` returns `None`.
It opens no file and resolves nothing: a request is what the text asks for, and
one marked `guessed` may lead nowhere, as `shop.tax` does when `tax` is a
function of `shop`.
When `read.unknown` is set, the text was read in part or not at all, and the
field says why.

Building the crate needs a C compiler, for the grammars of Python, Rust, Java,
Kotlin and Swift.

## Correct what a file's text declares it imports

The scan writes down what a file's text declares. A test that calls
`vi.mock('./api')` imports `./api` by the letter and runs none of it; a Relay
component that calls `jsresource('./panel')` names a module in a notation no
parser reads and runs all of it.

`@variance-authority/sense/taint` is the second table of imports that corrects
both — per file, what is subtracted and what is added, joined onto the records
after the scan. The word is not dataflow taint analysis: nothing here tracks
values, and a *taint* is only an overlay on the import graph. The records, the
parse cache and the record cache are left as they were read, so the same scan
can be viewed under several taints, or none.

```ts
import {
  readPublishedSources,
  sourcesWithin,
  updateSourceIndex,
} from '@variance-authority/sense/published';
import { mockTaint, taintFile, taintRecords } from '@variance-authority/sense/taint';
import { affectedBy, relationsOfFiles } from '@variance-authority/core/relate';

const { path } = await updateSourceIndex(process.cwd());
const records = sourcesWithin((await readPublishedSources(path)).records, process.cwd(), ['src']);
const tainted = await taintRecords(records, [mockTaint(), await taintFile('variance.taint.json')], { root: '.' });
const relations = relationsOfFiles(tainted.records, { shadows: tainted.shadows });

affectedBy(relations, ['src/api.ts']).files; // no test that mocks `./api`
```

The two halves land in different places. A `+` is one more import the file
makes: an edge on its record, resolved the way the scan resolves any other, and
reported in `tainted.additions`. A `-` is not one edge fewer. `vi.mock('./api')`
replaces `api.ts` for the whole of that test's run — for the test, for the
component it imports, for anything under it — so it is the module taken out of
the graph as seen from that file, at every level. It lands in `tainted.shadows`,
keyed by file, and a graph built with that table applies it to every walk: a
change affects a file only when some trail from the change arrives without
crossing one of its shadows, and what is reached only through such a file goes
with it. `affectedBy` names the files it left out this way in `shadowed`.

You can apply a taint to existing records on a machine without the native
addon. A package entry that resolves directly to an implementation still
adds or shadows that file. The addon can find an executable behind a declaration
and distinguish a missing package entry from a malformed one. Without it, a
declaration or failed package lookup leaves an addition in the record’s
`unresolved` list and a removal creates no shadow. The portable resolver can
report a later `default` target as a success when the active package condition
is `null`. In automatic mode the native addon enforces the active condition’s refusal.

An addition can name a file outside the directories the scan walked. That file
comes back as a record of its own, marked `unknown` rather than given an empty
edge list: nobody read it, so the graph has none of its edges and the recorded
run answers for what it loads. Point the scan at its directory to have it read.

Every shadow and every addition keeps the name of whoever added it.
`tainted.shadowedBy` is the file, the file it never reaches, and the taints that
named it; `tainted.addedBy` is the same for additions. Two taints that shadow
one module are both credited, so a test left out of a selection can be traced to
a hand-written table or to the mock reader.

`mockTaint` reads `vi.mock`, `jest.mock` and `sb.mock` calls from test,
spec, story and setup files. A mock subtracts its target; a real module loaded
by its factory adds that target. Matching additions and subtractions cancel:
`jest.mock('./api', () => jest.requireActual('./api'))` leaves existing imports
unchanged and adds no dependency when the file never imports `./api`.
A factory loading `./other` instead subtracts `./api` and adds `./other`.

A `requireActual` or `importActual` outside a mock factory is an independent
real load, including inside `beforeEach`, and adds its module without shadowing
it. A factory that refers to the loader vitest passes as its first argument,
whatever the parameter is named, an opaque factory, and a spy mock leave
existing imports unchanged. `doMock` does not shadow static imports that ran
before it. Nonliteral mock targets cannot be resolved and leave existing edges
unchanged. Pass `callers` to name other mocking objects and `files` to widen
which files are read.

`taintFile` reads a JSON table you keep beside the repository, keyed by file
path with `-` and `+` rows, and `taintTable` builds the same taint from a table
already in memory:

```json
{
  "src/cart.test.ts": { "-": ["./api"] },
  "src/panel.tsx": { "+": ["./panel.relay", "./panel.css"] }
}
```

For framework calls that name modules as string arguments, `moduleCallsTaint`
parses only a caller-supplied candidate set. The set is required: finding a rare
convention must not open every module merely to run a text check. Bootstrap it
with the repository's text search, then maintain it from editor, watcher or
changed-file events.

```ts
import { moduleCallsTaint } from '@variance-authority/sense/taint';

const loaders = moduleCallsTaint({
  name: 'application-loaders-v1',
  files: new Set(['src/routes/orders.entrypoint.tsx']),
  calls: { JSResourceForUserVisible: 0, importCond: [1, 2] },
});
```

`name` is the cache and report identity; change it when the rule changes so an
old answer cannot be reused under new semantics. `calls` maps each exact callee
identifier to the zero-based argument position, or positions, that contain
module specifiers. `files` is the candidate set and is never widened by Sense.

Only literal strings and templates without substitutions become additions. A
callback containing `import()` is left alone because the native module parser
already records it. Call names and argument positions belong to the consumer;
Sense ships no framework vocabulary.

Under more than one taint the subtractions are unioned and so are the additions,
and the two never contend: an edge one taint adds to a file another taint
shadows is an edge into a node the file's run never covers, and the shadow
wins, the way the mock wins at runtime.

Hand `taintRecords` the `cache` the index holds, so an unchanged file is not
opened or parsed a second time. The scan records what each file mocks in its
parse without applying it, so the records keep every edge and `mockTaint()`
answers from that parse without opening the file. A `mockTaint` given its own
`callers` answers a question the scan did not, and reads the file once; that
answer, like any other reader's, is kept under a digest over the file's bytes
and the reader's name:

```ts
const { records, cache } = await readPublishedSources(path);
const tainted = await taintRecords(sourcesWithin(records, process.cwd(), ['src']), [mockTaint()], { root: '.', cache });
```

`runGraphOf` is that whole fold in one call, the graph `variance covering
--since` and an MCP host's source tree both walk: the mocks read unasked, your
`taints` joined after them, and the result folded with its shadows. Pass
`depends` from the lockfile to reach a transitive bump, and `uses` to say how
each file uses what its parse imports; an edge a taint added was never parsed,
so it is read as used whole:

```ts
import { runGraphOf } from '@variance-authority/sense/taint';

const relations = await runGraphOf(records, { root: '.', cache: source.cache, taints: [await taintFile('variance.taint.json')] });
```

### Check a taint against the record

A taint is the static reading of what a file's run reaches; a coverage record
is the observation of what it did.
Where both exist, `auditTaints` compares one with the other and names every
disagreement as a coordinate to look at:

```ts
import { auditTaints } from '@variance-authority/sense/taint';
import { readTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';

// `relations` and `tainted` come from the sample above.
const coverage = await readTestCoverage(testCoverageFile(process.cwd()));
for (const { test, module, kind } of auditTaints(coverage, relations, tainted)) {
  console.log(`${test} ${kind} ${module}`);
}
```

`shadowed-but-entered` is a module the test shadows and the record shows it
covered: the taint is wrong about that mock, or the mock did not take.
`reachable-but-not-entered` is a module the test reaches on the graph past its
shadows and nobody covered for it: an import the run never loaded, or a mock no
taint lists yet. `added-but-not-entered` is an addition the record never placed
the test in. Only an instrumented module counts as evidence, and only a complete
observation counts as evidence of absence. Where a taint's reading disagrees
with the record, the deviation names its `taints` — the table or reader to go
and correct. Pass `knownAs` when the record lists a module under a built name.

## Read the record yourself

`selectTestFiles` answers with paths and `deviationOfTests` with line counts;
both discard the rest of the snapshot. To see the regions themselves — which
blocks a module has and which test files covered each one — read the snapshot as
its logical model:

```ts
import { readTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';

const coverage = await readTestCoverage(testCoverageFile(process.cwd()));

for (const module of coverage.modules) {
  // Recorded as unknown. Widen to the whole module rather than reading blocks
  // that were never collected.
  if (!module.instrumented) continue;

  for (const block of module.blocks) {
    console.log(module.file, block.kind, block.startLine, block.endLine, block.testFiles);
    if (block.loadedBy !== undefined) console.log('  loaded by', block.loadedBy);
  }
}
```

The snapshot is a binary artifact, so this is the only way to read the evidence
your own runs produced rather than the two summaries above. `writeTestCoverage`
is the other direction — the same shape, landed whole under a rename, where
`readTestCoverage` and every runner seam will find it.

Crossings here name **test files** and record no call-stack depth. That is the
recorded granularity, not a limit of this reader; see
[Record which case covered a region](#record-which-case-covered-a-region).

The snapshot also notes the commit it was recorded at.
`readTestCoverage(file)` hands it back under `commit`, so a caller can
`git diff <commit> HEAD` for the distance from the recording to the working
tree. A recording made outside a checkout has no commit, and an index that
records no commit has nothing to diff against, so a caller with one runs
the suite it would have run anyway.

`readableTestCoverage(root, options)` finds the record to read, nearest layer
first. `nearestRecord(root, options)` finds the same one and says whose it is:
`own`, `mainline` or `primary`. A record fetched for another mainline is no
layer: a reader that knows the selected mainline passes it as `selected`, here
and to `lastFetchedMainline` and `prepareRecord`. A caller with none to pass, such
as a runner seam, takes what was fetched. A shard passes `beneath`: the
checkout's own record is passed over, so every pass of the shard selects from
the record it was handed, not from what an earlier pass of it ran.
`readsHanded(sharded, root, file, cacheRoot)` says whether that holds: the run is
a shard, and a record was handed to this checkout. The Vitest, Jest and
Playwright seams read whether a run is a shard from the runner's resolved
`shard`, whether the command line or the runner's API, such as `startVitest` or
Jest's `runCLI`, set it. The Rstest seam reads it from the command line.

### Read where the loads drift from the walk

The record holds what each test file loaded; the import graph holds what its
imports reach. A load the walk does not reach is drift: a `moduleNameMapper`
entry, a `__mocks__` file, a setup file, a lazy `import()` behind a flag. It is
an observed load, not a defect, and it never changes what a selection runs.
`driftFromWalk` names each one, a row per test file and loaded file, and its
`sourceOf` names a built file by its source. `driftChange` compares two sides'
rows for the test files both observed whole, and its `present` says which
baseline test files the checkout still holds; the rest are listed as removed:

```ts
import { driftChange, driftFromWalk } from '@variance-authority/sense/drift';
import { readTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';

const coverage = await readTestCoverage(testCoverageFile(process.cwd()));
const { rows } = driftFromWalk(relations, coverage.modules, ['test/setup.ts'], {
  sourceOf: (file) => file,
});
const change = driftChange(baseline, { rows, observed, held }, {
  present: (test) => existsSync(test),
});
console.log(change.grown, change.shrunk, change.notCompared);
```

`variance review` reads the mainline's record against the merge base's walk —
`baseEdgesOf` undoes the change's edges — and writes the grown and shrunk rows
into the pull request's comment.

## Fold shards into one snapshot

A suite too large for one machine runs across N jobs and ends with N snapshots,
each a whole observation of its own test files and a partial one of every module
they share. Every question is about the suite, and no shard can answer it.
`combineRecords` writes the one record the unsharded run would have written,
coverage and cases together, and the same bytes in any order. It runs in the
native addon and reads nothing but the shards:

```ts
import { readFile } from 'node:fs/promises';
import { combineRecords, landedCoverage } from '@variance-authority/sense/landing';
import { openTestCoverage } from '@variance-authority/sense/record';
import { prepareRecord } from '@variance-authority/sense/mainline';
import { testCoverageFile, writeCoverageBytes } from '@variance-authority/sense/record-location';
import { withIndexLock } from '@variance-authority/sense/record-upkeep';

const combined = 'artifacts/coverage.bin';
const { commit, tests } = combineRecords(['shard-1/coverage.bin', 'shard-2/coverage.bin'], combined);

const file = testCoverageFile(process.cwd());
const landed = await withIndexLock(file, async (lock) => {
  await prepareRecord(lock, process.cwd(), openTestCoverage(await readFile(combined)).instrumentation);
  let previous: Uint8Array | undefined;
  try {
    previous = await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  await writeCoverageBytes(file, landedCoverage(previous, await readFile(combined)));
});
if (!landed.held) throw new Error(`another process is writing ${file}`);
console.log(`${tests} test files at ${commit ?? 'no commit'}`);
```

Record each shard through the ordinary seams with `coverageFile` pointing at
that job's artifact, and combine the artifacts in a job of their own. Each
shard's record carries its cases, so the artifact is the one file, and the
combined record carries the cases of every shard. `combineRecords` refuses, by
name, shards that were not one run: different commits or probe recipes, shards
that started from different records, a test file two shards both recorded, a
shard that kept cases beside one that kept none, or a part it cannot read.
A Vitest, Jest or Rstest shard whose every test was skipped before it started
says so in its case index, and combines.

`landedCoverage` lays the combined coverage over the record already at `file`,
bytes in and bytes out, in the native addon: no snapshot is decoded, so the
landing costs the columns it carries rather than a model of them. A record at
`file` that this build cannot read, or one written under other probes, was
written by another build, and the lay refuses it with the reason rather than
replace it. `writeCoverageBytes` stages the bytes beside `file` and renames them
over it, so a reader sees the previous record or this one. `withIndexLock` on
`file` is the lock every seam takes to write the record, so no run writes it
while you land.

`prepareRecord` makes the record at `file` one the fold can land on, under the
lock you land in, so another run cannot land between the old record going and
the base arriving. A record
in the checkout's cache under other probes than the ones you pass is another
build's and rebuilt by the next run, so it goes, with the files beside it, and
one printed line names the file and both sets of probes. It then calls
`seedTestCoverage`, which `{ alone: true }` skips for a shard recording no base.

In a worktree, `seedTestCoverage` first copies the primary checkout's snapshot
and case index into the worktree's own record, so the fold lands over the
suite's record rather than over nothing. Beside them it writes a copy of the
primary checkout's runs record, with no run of the worktree's in it, so a test
your worktree has not run is read from where a run last finished it there. A test that
record does not place is read from where its runs started, and a reading in
either checkout reports it as assumed. When the primary checkout has no runs
record, or one naming another commit than its snapshot, nothing is written. The
copy lists no run of the worktree's, so `variance review` still requires a run
or `--since`. A snapshot written under other probes than the ones you pass,
the combined record's, is not copied, because the fold could not be laid over
it: `seedTestCoverage` returns it as passed over and copies nothing. In the
primary checkout, or for a file you named yourself, it does nothing.

The recipe lays coverage. To land the cases too, in the same write, run
`variance journeys <shard.bin>...` from the `cli` package: it combines the
shards the same way, lays the coverage and the cases over the checkout's record
under that lock, and writes the runs record beside it.

Folding refuses by name, on one rule: the result must not hold anything
one run could not. Shards recorded under different probe recipes or at
different commits were not one run — and *absent* is a value there, so a shard
recorded outside a checkout does not fold under a commit it never named. A test
file two shards both recorded is a split that overlapped, and a module two
shards built from different source has regions that do not name each other.
Where the shards disagree about whether a module was readable, the instrumented
rows answer: a shard that could not instrument a module takes nothing from a
shard that did.

A fold is a fan-in and a lay is a layer; they are not interchangeable. A layer
positions the result where the newer side stands and retires what that side
re-recorded whole, which is what landing a run over a base means and would make
a fold depend on the order its shards were named in. A test the newer side did
not run is kept as it was, unless a region it covered was rewritten underneath
it: then it is kept incomplete and runs at the next selection.

## Instrument one module

`@variance-authority/sense/instrument` is a pure source transform, for a build
that is neither of the seams above:

```ts
import { instrument } from '@variance-authority/sense/instrument';

const sourceText = 'export const price = (n: number) => (n > 0 ? n : 0);';
const moduleId = 'src/price.ts';
const result = instrument(sourceText, moduleId);
if (result === undefined) {
  // The parser could not establish a safe tree. Keep the module uninstrumented.
} else {
  const transformedSource = result.code;
  const regions = result.blocks;
}
```

The transform inserts one-line probes at module, function, branch, continuation,
loop, `switch`, handler, and `await` boundaries. Each probe marks entry into one
**arrival region**: a stretch of code reachable under exactly one guard, such as
an `if` body or a `catch`. `result.blocks` gives each probe's ordinal, source
range, own-source digest, and the ordinal of its enclosing arrival region. A
guard belongs to the region before its outcomes, so editing the guard changes
that region's digest while an edit inside one outcome does not. `sourceDigest`
names the exact input and `instrumentation` names the probe recipe. The original
line count is preserved; columns shift, because the transform does not print or
source-map the file.

A probe is one counter increment, and the transform is paid once per changed
file rather than once per test — about 0.14 ms a module, two fifths of that
already the platform's
([the execution record](https://variance-authority.dev/docs/execution-record)).
The walk runs in the native addon, which ships for macOS on Apple silicon,
Linux on x64 and arm64 with glibc, and Windows on x64. On any other host
`instrument` throws and names why the addon did not load, because a run that
records nothing would look like a run in which nothing ran.

If a module cannot be parsed, `instrument` returns `undefined`. Check for that
before reading `result.blocks`: a missing result and an empty block list are
different facts, and only the caller can keep them apart.

A function stringified into a browser, worker, or other realm loses the
generated runtime declarations and throws at its first probe. The transform
leaves one kind bare: the function a module passes to Playwright's or
Puppeteer's `evaluate`, `evaluateAll`, `evaluateHandle`, `evaluateOnNewDocument`,
`addInitScript`, `waitForFunction`, `$eval` or `$$eval`, matched by method name
on any receiver. It finds the function when you write it at the call, or name a
function declaration, or a variable never reassigned, of the same module.
That function gets no probes; an edit inside it is charged to the region around
it, which is the module's when it is declared at the top level. A function
declaration exists from the moment its block starts, so when you write one after
an early `return`, it gets a region probed where the block starts: an edit
inside it reaches the tests that returned early too. Every `case` of a `switch`
is one block, so a declaration under one case is charged to the tests that
reached the `switch`, whichever case they took. A function you import and pass,
take as a parameter, or build with `new Function` is not found, so leave the
module that writes it uninstrumented: out of the seam's `include`, or not passed
to `instrument`.

The third argument is the id the probes report, and defaults to the file. When
the journals go to `recordExecution`, pass `moduleId(file, sourceText)` from
`@variance-authority/sense/journal`: the file's repository-relative path and a
digest of the text, `src/price.ts@<digest>`. `recordExecution` reads that file
from the checkout and cuts it again to learn what each ordinal means. A module
whose id names no file under the root is left out of the record, and the
subjects that ran it are recorded incomplete.

The fourth argument picks the recipe. `{ mode: 'entries' }` places a probe at
the module and at every function body and nothing inside them — no branch, loop,
handler or `await` — so a run pays one probe per function rather than one per
decision. A function has the same name and path under either mode; what changes
is how many regions there are. The two recipes number regions differently, so
each reports under its own `instrumentation` id: `instrumentationId(mode)` gives
it and `instrumentModeOf(id)` reads it back, and nothing that reads one recipe's
journals or snapshots accepts the other's.

## See where two observers parted

`journeyDivergences` answers a question no static reading of the same code can: one
file, two observers, and not the same path through it. Three stories mount
`CartCard`, one of them clicks Remove, and the `onClick` body is a region the
other two have never been inside — same file, same import graph, same props.

```ts
import { journeyDivergences, readTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';

// `subjectsThisRunPainted` is the list of subject ids your driver just recorded.
const coverage = await readTestCoverage(testCoverageFile(process.cwd()));
const apart = journeyDivergences(coverage, {
  observers: subjectsThisRunPainted,
});

for (const module of apart) {
  for (const region of module.parted) {
    console.log(module.file, region.name, region.startLine, region.entered, region.missed);
  }
}
```

    app/src/components/CartCard.tsx  CartCard/onClick  51
      covered  story:cart-card--removing
      missed   story:cart-card--item, story:cart-card--verbose

The pool per module is whoever covered a region with source of its own, which is
not whoever loaded the file: a module root is crossed on import, so every
subject in a bundle crosses every module in it. `observers` narrows further to
the subjects a run actually painted — the snapshot accumulates, and without it a
subject deleted two commits ago stays a party to every parting it was recorded
in. An observation recorded `complete: false` is dropped from the pool rather
than counted as having missed.

`unentered` is the weaker sibling finding: regions with source of their own that
**no** observer covered. Not *these two renders disagree* but *this run never
went here at all*.

## Measure test-file deviation

Deviation compares what a test file can statically reach with what it covers in
a complete instrumented run. Scan both product and test directories, then join
those records to the snapshot:

```ts
import {
  readPublishedSources,
  sourcesWithin,
  updateSourceIndex,
} from '@variance-authority/sense/published';
import { deviationOfTests } from '@variance-authority/sense/selection';
import { testCoverageFile } from '@variance-authority/sense/record-location';

const root = process.cwd();
const update = await updateSourceIndex(root);
if (update.refused !== undefined) throw new Error(update.refused);
const records = sourcesWithin((await readPublishedSources(update.path)).records, root, ['src', 'test']);
const variation = await deviationOfTests(testCoverageFile(root), { root, records });

console.log(variation.coverage);
console.log(variation.sensitivity);
console.log(variation.tests);
```

`records` must include each test file whose deviation is measured.

Each `tests` row is one test file, not one `it` block. `baseline` counts the
non-blank lines in JavaScript and TypeScript modules reachable from that test
file, excluding the test file itself. `slice` counts lines owned by the
narrowest covered source regions. The row's `sensitivity` is
`slice.loc / baseline.loc`, and `deviation` is `1 - sensitivity`.

`coverage` is the union of every slice, and `coverageRatio` compares that union
with the union of every baseline; shared modules and lines count once.
Suite-level `sensitivity` is the arithmetic mean of the per-test ratios, so a
large test file does not outweigh a small one. A test file, or a file it
imports, that is missing from `records` leaves that row's `baseline`,
`sensitivity`, and `deviation` absent — check for `undefined` rather than
treating a missing value as `0`. If any row is indeterminate, the suite
baseline, coverage ratio, and sensitivity are absent too. A file whose imports
could not all be read counts in the baseline with the edges the scan read.

## Find the tests that cover a line

`coveringTests` is the point query for coding agents, editors, and navigation
integrations. It takes an `ExecutionIndex` plus a source line or function, and
returns individual test identities ordered by their shortest observed call-stack
depth. `coveringTestsInFile` answers the whole indexed file in one operation:

The query identifies the tests that crossed a line; [on
testing](https://variance-authority.dev/docs/on-testing) explains why this
evidence cannot decide whether any of them is redundant.

```ts
import {
  coveringTests,
  coveringTestsInFile,
  type ExecutionIndex,
} from '@variance-authority/sense/execution';

const index: ExecutionIndex = {
  tests: [{ id: 'cart/staff', file: 'test/cart.test.ts', name: 'applies the staff discount' }],
  modules: [{
    file: 'src/cart/total.ts',
    blocks: [{
      kind: 'function',
      name: 'priceOf',
      path: 'entry',
      startLine: 10,
      endLine: 18,
      source: true,
      crossings: [{ test: 0, distance: 2 }],
    }],
  }],
};

const nearest = coveringTests(index, {
  file: 'src/cart/total.ts',
  function: 'priceOf',
});

const decorations = coveringTestsInFile(index, 'src/cart/total.ts');
```

The index above is written out by hand so the sample runs on its own. In
practice it comes from a recording — see below, or from an editor's test runner,
a debugger, or a language server. `variance covering` asks the same query of
the recording on the command line.

A line resolves to the regions a change to it would select. A line inside a
branch is the branch's alone, so tests that only covered the enclosing function
do not leak into it. A line that opens a branch, such as `if (observer) {`, also
holds the condition the enclosing region evaluates, so it answers with the
tests of both. A function lookup matches its exact indexed name. Repeated observations of one
test collapse to the minimum distance. `id` distinguishes tests with the same
file and name. The bulk result groups adjacent lines with identical tests and
distances into inclusive ranges; an indexed but unreached range has an empty
`tests` list, while lines absent from the instrumented source regions have no
range. Missing source returns no answer; an invalid test reference or distance
throws.

`keep` in the options names only the cases it keeps, and the ranges fold over
what is left, so a boundary still marks where the claim on the code changes. A
range that names cases lists under `unentered` the regions on it no case
entered, such as a one-line branch whose line the function around it also
charges. `unenteredSaid(regions)` says it once for a file, as `variance covering`
prints it: a region several ranges hold is named once, the ones with the same
reason share a sentence by kind, and each hole keeps its own with the cases that
stopped short of it. `whyUnentered(stopped)` closes each: unwalked, a hole, or
neither when the record cannot tell.

A region that ran only while its module evaluated names the cases whose files
loaded the module. `loadedBy` in the options takes the test files the record
says loaded it, `testFilesLoadingFromView(coverage, file)`, and `loadedIn` the
ones it says loaded one region, read off `loadersByRegion(coverage, file)` by the
region's address; a region whose own set is empty takes the module's. A file that mocks
the module is none of them. Without either, `relations` names the files that
import the module.

`coveringChange(index, changed)` reads the regions a set of changed lines falls
in, each with its cases, its passengers and the cases that stopped short of it.
With `addresses` set each region also carries the address the case index
keeps it by, the same in every record of its module, so a reader joins one
region across several suites' records.

Every seam here writes an `ExecutionIndex` into its snapshot. In the snapshot
a crossing joins the whole test file, which is the granularity selection
spends; in the index it joins the case.

### Record which case covered a region

Every run wrapped in `withTestSelection` — any seam — writes an
`ExecutionIndex` into the record at `coverageFile`, as its `cases` section, so
the one file that is cached, layered, shared and sharded carries both. A record
written without cases reads as one that kept none. A run of some files replaces
the cases of those files and keeps the rest, as the coverage does. Two more
sections stay on the machine that ran: `cases.last` names the run that wrote
the index last, and `cases.before` holds what the index had for that run's
files before it. Runs at one commit add to `cases.before` rather than replace
it, so a suite split over several invocations keeps every file's replaced
cases. `cases.last` names the commit those cases were recorded at under
`before`, until a run at the same commit runs a file again. A share, a seed or
a fetch carries the index and drops those two, because the run they name is
not the taker's. `caseMotion(base, now, { diff })` compares two indexes region
by region and names each region whose cases changed: lost, hidden, thinned or
gained. `diff` is the `-U0` diff from the text `base` was recorded over to the
text `now` was, by file, and it is the only way a region is paired: it carries
each region at the base to the lines it stands on now. `relations` lets it name the stopped case behind a hidden region, and
`exclude` leaves out modules whose motion belongs to another change.
A region is listed as `unmeasured`, not lost, when a case that ran it at the
base is marked `overwritten` anywhere in the region's module: code there changed
after that case last ran, so nothing measured whether it still runs the region.
So is one the base names other cases of, while a case marked anywhere in the
module now may run it: `base` marks that case in the module too, or does not
hold it. Its `unknown` lists that case. A region cases run now is
`unmeasured` too, not gained, when the base names no case of it and marks one
that may have run it, listed as its `unknown`. A case of a deleted test
file is dropped by the next recording, so its region is lost.
When you
compare only the cases that ran, pass the rest of the record as `retained`: a
region one of those cases reaches keeps it at both ends, so it is not lost
because the cases that ran stopped reaching it.
A region is listed as `unplaced` when an edit touched it and the diff does not
say which region of its kind and name on those lines it is now, such as a
callback edited while another was written beside it. It is not said to be lost, and none of those
regions is said to be gained.
`decodeExecutionIndex` reads the index out of the record:

```ts
import { readFile } from 'node:fs/promises';
import { coveringTests, decodeExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';

const index = decodeExecutionIndex(await readFile(testCoverageFile(process.cwd())));
const walked = coveringTests(index, { file: 'src/cart/total.ts', line: 14 });
```

A test file that runs in a page — Vitest or Rstest browser mode — is recorded
per file only. That run writes the snapshot and no index, and prints a warning
about it.

The index is the same relation the snapshot holds, read at case granularity
rather than file granularity, so it grows with cases times regions. Written as
columns it is under a megabyte for a suite whose JSON spelling of the same
relation is twenty-seven. JSON is the spelling a tool that records per-case
crossings of its own supplies, and every reader here takes it.

Each entry in `index.tests` is keyed by the case's **coordinate**: the
project-relative test file, then the describe path and the test name, joined by
` > `.

```text
test/checkout.test.tsx > checkout > submits
```

A name is the coordinate, so the identity is the name and not the runner's
positional id, which changes the moment a case is inserted above it. Two cases
in one file may share a coordinate; the repeat is numbered, so the second reads
`<coordinate>#1`. A case run by a named project carries the project's name in
front, the way Vitest prints it:
`|compiled| test/checkout.test.tsx > checkout > submits`. The name is the one
the runner gives the project:

| Runner | The project's name |
| --- | --- |
| Vitest | `test.name`, else its `package.json` name or directory; an inline project without one is named by its place in the list |
| Jest | `displayName`, a string or its `name` |
| Playwright | `name` |

So a file two projects both run is two cases, and a run filtered to one project
(`--project`, `--selectProjects`) or split into shards names each case the same
as a full run. A project without a name keeps the plain coordinate, and so does
every Rstest case: its case context does not name the project. Any other
producer of an
`ExecutionIndex` — and anything joining against one, such as an Eyes journal
read by `variance distill` — has to key the same test by the same string.

A Jest run that takes a file in one of its projects (`--selectProjects`,
`--findRelatedTests`) replaces what that project recorded of the file and keeps
what the other projects did. When the run left out a project whose patterns take
the file, and the record holds cases of the file in that project or holds the file
without any case, the file is recorded as incomplete: it is selected on every
change, including one only the other project enters, until one run has every
project that takes it. The patterns are the ones in the configuration: where
`--testMatch` on the command line gives a project files its configuration does
not, a run that leaves that project out replaces the whole record of them. If you work in one
project after a run of all of them, each file you run there that another project
also runs is selected every time until then. A file only one project takes
narrows as usual, and so does one whose recorded cases are all of the project you
run. `mode: 'loads'` records no cases, so there a file two projects share is
selected every time from the second run of one project on. A CI that gives each project
a job of its own never has such a run, so there a file two projects share is
selected every time.

A Vitest run keeps the other projects' record in the same way, whether
`--project`, `related` or `--changed` left them out. Under `--project` the seam
reads the left-out projects from the recorded cases, so a run of one project
replaces a file recorded without cases: by `mode: 'loads'`, in Vitest's browser
mode, or with cases that run at once and no `continuations: true`. Run all of
such a file's projects together. However a project was left out, a file that has
cases in some of its projects keeps only those projects' record. A project you
remove from the configuration leaves the record at the next run without
`--project`.

Give each Jest project a `displayName`: projects without one are recorded as one
project, so a run of one of them replaces what the others recorded. An Rstest
run of one project (`--project`) replaces the file's record too, so run all of a
file's projects together there.

A case owns a crossing when the probe fired while that case was the one
running, not inside a start-and-stop bracket around it. A suite runs its cases
one at a time, so by default *the case running now* is a variable: the case
that a crossing joins is a single read, and recording per case costs what
recording per file costs. Two cases open at once cannot both be that variable,
so their file is recorded as a whole: it has no case frames, and every case in
it is credited with what the file covered. The run prints a warning that names
both cases and suggests `{ continuations: true }`.

Pass `continuations: true` and each case gets an asynchronous scope instead.
Work a case started and did not await is then charged to the case that started
it however late it settles, several cases may be in flight at once, and
`test.concurrent` and `describe.concurrent` record as the separate cases they
are rather than each being credited with what the others did. Reading which
continuation is running costs 4.7 nanoseconds a crossing over the variable —
6.3 ns against 1.6, of which 5.5 is `getStore()` itself. A microbenchmark
separates the two modes on that; a suite does not. Over zod's 5,656 cases —
ten interleaved repetitions of each arm — the crossing count predicts 0.2% and
the runs do not resolve it. The case axis as a whole spends 6.1% more time
inside the tests than the same run recorded per file, 3.5% on TanStack Query,
and instrumenting at all costs 6.9% and 4.0% on those two suites.

On Node 22 and 23 the async context is kept in a linked list rather than a
frame; `--no-async-context-frame` on a newer runtime reproduces it and reads
8.4 ns a crossing, 44% above the frame.

The mode also answers a question of its own. A crossing that arrives after its
case has settled is that case still working, and the file prints the cases that
did it when it finishes:

```text
variance-authority: async work still running after its case finished in test/checkout.test.tsx (recorded against the case that started it):
  checkout > submits
```

Those are the tests that are still running when the next one starts — the ones
that break their neighbours. Without `continuations`, a case that returns
before its work does simply leaves that work in the ambient bucket, which every
case in the file is credited with: over-inclusive, which is the safe direction,
and silent. Turn the mode on to stop it being silent.

Under Jest the scope comes from the runner rather than from the realm. Jest
exposes no hook that wraps a case, so the seam registers a jest-circus event
handler and replaces the body on the case object the runner is about to call.
Which registrar declared the case does not come into it: a file that imported
`it` from `@jest/globals` — what `injectGlobals: false` forces, and what any
file may do regardless — is bracketed like any other. The realm's `test` and
`it` are wrapped as well, for a project that replaced the runner. A
`test.concurrent` case, whose body starts outside the runner's own bracket, is
named by the full name Jest reports for it, read off the case `test_fn_start`
hands over.

Every crossing has `distance: 0`: the recording holds which case covered a
region, not how it got there, so every answer is ordered by identity rather
than by depth. Anything a file covered before its first case — imports, `beforeAll`,
top-level evaluation — is credited to every case in that file.

**The index grows with cases; file selection reads the snapshot.** The case
axis grows the relation by roughly the number of cases that share a file, and
the growth does not compress away, because two regions of one module are
covered by *different* subsets of cases — which is exactly the information the
index records. Recording 4,011 cases over 364 test files of this repository
produced 28.8 MB of the JSON above against a 681 KB snapshot. The index answers
a coding agent asking which five of two hundred cases walked the branch you just
changed; selecting test files over every region there is reads the snapshot.

### Record which test line reached a region

A case's crossings name the regions it reached, not the statement of the test
that reached each one. Under the Vitest, Jest and Rstest seams, and under
[a runner of your own](#record-a-runner-this-package-has-no-seam-for), every
case also records, for each region it crossed, the line of the test statement
that first reached it, and whether that statement was the case's own or a
hook's. Those lines are the test's cadence: what each of its statements added
to what the case reached. Under Playwright, `withTestSelection` from
[`@variance-authority/playwright-test`](https://variance-authority.dev/reference/packages/playwright-test#record-which-spec-line-reached-each-region)
records the same lines for what a spec's page reached.

The seam's transform puts a call in front of every statement of a test or hook
body in a test file. It goes into nested blocks but not into nested functions,
so the callback you hand to `waitFor` belongs to the statement that hands it
over. The call stores the length of the case's log beside the statement's line;
it takes no snapshot and reads nothing. When the case closes, each region is
charged to the last statement before its first entry:

| The region was first reached by | It is recorded at |
| --- | --- |
| a statement of the case | that statement's line |
| a `beforeEach` or another hook, and not by the case itself | the hook's statement, flagged as a hook's |
| an import or top-level code, before any statement ran | line 0, flagged as a hook's |

The transform finds a body by the registrar it is handed to: `it`, `test`,
their `.each`, `.only` and `.skip`, and the four hooks, inside `describe` and
Playwright's `test.describe`. A body handed over by
name, one a registrar from `test.extend` or a renamed import takes, and one a
helper outside the test file writes, such as a shared conformance suite, run
uncut, and their cases record no lines. So does every case a record written
without them carried. The record keeps such a
case apart from one that reached nothing: lines not recorded is not an empty
answer. When a case's asynchronous work interleaves differently from run to
run, the line recorded is the one this run reached the region from. Selection
reads none of it: which cases run is still decided by the crossings.

On this repository's 8,191 cases the lines add 105 KB to a 4.79 MB record,
2.2%, and on MUI's `mui-material`, 4,822 cases, 66 KB to 2.70 MB, 2.4%. The
suite's duration stays inside its run-to-run spread on both, over three runs
each with and without them: 48.9–51.9 s against 48.8–56.3 s here, 16.2–16.5 s
against 16.0–17.2 s on MUI.

The same call times the case's own statements under Vitest, Jest and Rstest.
Each call reads a clock taken before a test can fake its timers, and adds the
time since the call before it to that statement's line; the end of the case
closes the last one. A case the runner stops at its timeout ends where that
attempt ends, hooks included, so the statement it was waiting in holds the
wait; where attempts overlap the runner's signal names no case, and a stopped
one is closed where its file ends, never short of what it took. A statement in a loop holds the sum of its runs, and a
hook's statements are not timed. The record keeps one statement per case: the
line that took longest and its whole milliseconds, which
[`variance ask slowest-tests`](https://variance-authority.dev/agents/cli#find-the-tests-close-to-their-limit)
prints under the case. A case whose statements all took under a millisecond
records none, which is not a time of zero. Selection reads none of it.

Pass `cadence: false` to leave test files as you wrote them and write neither
the lines nor the times. A Jest journey run leaves test files as they are either way.

### Record the state each test ran under

Coverage records which test ran a piece of code. A case precondition records
the state that test ran it under: a feature flag, what a mock returns, which
fixture signs in. Call `variancePrecondition` from
`@variance-authority/sense/precondition` in the test helper that changes the
state:

```ts
import { variancePrecondition } from '@variance-authority/sense/precondition';
import { flags } from '../src/flags.js';

export function setDiscountFlag(enabled: boolean): void {
  flags.discount = enabled;
  variancePrecondition('flags', { discount: enabled });
}
```

The first argument is a dimension you choose, so the key is recorded as
`flags:discount`. The entry point has no dependencies, and without a recording
the call does nothing, in Node and in a page. Vitest, Jest, Rstest and
Playwright record it; a seam that drives its own recorder calls
`listenForPreconditions` from `@variance-authority/sense/journal`. A case row
that holds no answer was recorded by a runner that does not record
preconditions: its preconditions are unmeasured, never none.

What the test says is a claim. A **breadcrumb**, `varianceBreadcrumb` from
`@variance-authority/event`, records what the code under test read, on the case
that ran it, and the readers print each read beside what the case said under
the same name. Vitest, Jest and Rstest record reads in Node, and Playwright in
the worker and in the page; `tests.read` is
absent from a row whose runner did not listen, and empty for a case that read
nothing.

[Case preconditions](https://variance-authority.dev/docs/case-preconditions)
is the full page, and
[`variance covering`](https://variance-authority.dev/docs/cli-reference#reading-the-state-each-covering-test-ran-under)
reads them back.

### Ask the index about a diff

`coveringChange` joins changed lines to the cases that went there, and
`formatCoveringChange` writes that join the way both this project's surfaces
write it. Pass the changed lines rather than the diff: `changedLines` is already
the one parse of it the file-grain selector uses, and two parses of one diff
disagree exactly at the renamed and binary paths a review is least able to
check.

```ts
import { changedLines } from '@variance-authority/sense/change';
import { coveringChange, formatCoveringChange } from '@variance-authority/sense/covering';
import { testCoverageFile } from '@variance-authority/sense/record-location';

const changed = coveringChange(index, changedLines(patch));
console.log(formatCoveringChange(changed, { from: testCoverageFile(process.cwd()) }));
```

Every changed file comes back, files with no row included — a reader that
dropped them would print a confident report about the half of the change it
happened to have measured. `recorded` separates the index having no row for a
file from the index recording that nobody covered it, and `cases` answers a
changed **test** file with the cases it declares, since the run instruments what
the tests import rather than the tests themselves. Within a region, `tests`
called in and `passengers` were only present while the module evaluated.

The formatter takes what the caller has evidence for about provenance — the ref
the diff was taken against, the file the index was read from, the commit it
stands at — and prints nothing for a field it is not given. A region may also
carry the `state` its caller read over more cases than it lists, as the CLI does
under `--where`; the words then follow the state, so a region only an unlisted
case ran reads as covered, not as a hole.
The CLI prints it under `variance covering --since`.

## What each host gives the recording

Every seam records the same three things — which regions the transform cut,
which of them an observer covered, and whether that observation was whole — into
one snapshot format. What differs is the unit an observation is attributed to,
which is whatever the host schedules, and where the per-case bracket goes.

| Host | A crossing joins | The per-case bracket it installs |
|---|---|---|
| Vitest | the test file | the case the runner is running, or its asynchronous scope under `continuations` |
| Jest | the test file | the body of every case the runner announces, whichever registrar declared it, plus `it` and `test` on the realm |
| Rstest | the test file | `it` and `test` on the realm and on `globalThis['@rstest/core']`, so an importing suite and a `globals: true` suite record alike |
| Playwright | the spec file | the test, which is already the window the driver closes |
| Storybook | the story | the story, which is already the subject the preview shows |
| Your runner, through `/runner` | the test file you observe | none: you call `observer.case` around each case |

None of the five seams requires a runner option to record cases. A host that
records cases writes the case index into the same coverage record as the
file-level snapshot.

Two answers are properties of the record rather than of a host, so they read the
same under every host:

- **A run that transforms nothing because every module came from a warm cache
  still attributes what its tests covered.** Each probe reports its file and a
  digest of the text it was placed on, and the run cuts that file again from
  the checkout to learn what each region means.
- **An observation that did not finish is dropped from the pool rather than
  counted as a miss,** so nothing a host retries or interrupts can justify a
  skip.

## Entrypoints

| import | Use it for | Requires |
|---|---|---|
| `@variance-authority/sense/vitest` | adding instrumentation, collection, and persistence to Vitest | Vitest `^4.1.0 \|\| ^5.0.0` and product tests |
| `@variance-authority/sense/jest` | the same around the transformer your project already uses | Jest 30 and product tests |
| `@variance-authority/sense/jest-transform`, `/jest-globals`, `/jest-setup`, `/jest-reporter` | the four modules `withTestSelection` names by path, for a configuration assembled by hand | Jest 30 |
| `@variance-authority/sense/precondition` | `variancePrecondition`, to record the state the running case ran under | nothing; a call outside a recording does nothing |
| `@variance-authority/sense/case-journey` | the running case's journey id, to put on a request to a service | a case recorded by `withJourneyCoverage` |
| `@variance-authority/sense/rstest` | the same as an Rspack loader and a reporter, for a suite Rstest bundles | Rstest `^0.12.0` and product tests |
| `@variance-authority/sense/probes-loader` | the loader that places the probes in a build Rspack or webpack bundles; `testSelectionRule` names it by path | Rspack or webpack |
| `@variance-authority/sense/rstest-loader`, `/rstest-after-loader` | the two loaders `withTestSelection` names by path, for a configuration assembled by hand | Rstest `^0.12.0` |
| `@variance-authority/sense/node-test` | `runNodeTest`, recording and selecting for a `node:test` suite in place of `node --test` | Node 22.15 or newer |
| `@variance-authority/sense/runner` | recording from a runner with no seam: opening and folding the run, instrumenting what it loads, and bracketing each test file and case | Node 22.15 or newer, and one test file at a time per process |
| `@variance-authority/sense/record-location` | where a suite keeps its record in this checkout, `testCoverageFile`, and the layers a run writes over it | a checkout |
| `@variance-authority/sense/selection` | selecting test files for a change from a record: `selectTestFiles`, `narrowByExecution`, and each stage they compose. The option `sourceAt` hands it the texts a record was made from | the record a wrapped run wrote, and a diff |
| `@variance-authority/sense/narrowing` | the reasons a selection narrows by: importers, routes, distance (`atDistance`) and references | a record or an import graph |
| `@variance-authority/sense/selection-run` | what a selecting run is handed by its environment | a wrapped run |
| `@variance-authority/sense/sessions` | a V8 session read against the sources it ran | a V8 coverage session |
| `@variance-authority/sense/change` | a diff as lines and regions, `changedLines`, placed in the text a record was made from | a unified diff |
| `@variance-authority/sense/suites` | the suites a repository declares, and how test files are placed: shard, order, precision step | a checkout |
| `@variance-authority/sense/mainline` | the mainline's record: the nearest one, fetched, seeded or pinned, and the install it ran on | a checkout |
| `@variance-authority/sense/commit-runs` | reading which commits a record holds a run of | a record |
| `@variance-authority/sense/stands` | one question asked of several commits a record stands on | a record that kept its commits |
| `@variance-authority/sense/job-record` | the record one CI job writes, and moving a milestone onto it | a CI job's checkout |
| `@variance-authority/sense/landing` | landing the shards of one run into one record, and naming the commits it holds | the shards' records |
| `@variance-authority/sense/record-upkeep` | the writers' lock, pruning, what has landed since a record was made, and the machine a run was timed on | a checkout |
| `@variance-authority/sense/coverage` | the snapshot: its model, opening, reading and writing its file, and where two readings diverge | a record |
| `@variance-authority/sense/coverage-count` | coverage counted by kind, distance, owner and fan-in, from an open record; `coverageBridges` names the files recorded calls fan into and out of | a record |
| `@variance-authority/sense/covering` | the tests that stand on a change or a place in the source, and the text that says so | a record |
| `@variance-authority/sense/execution` | the execution index: which test entered which region, `coveringTests`, and a region's state | an execution index |
| `@variance-authority/sense/cases` | the case index of a record: rows, times, attempts, eyes and motion, and its sections unpacked for a reader without zstd | a record that kept its cases |
| `@variance-authority/sense/case-said` | what a case is named, and what it said while it ran | a record that kept its cases |
| `@variance-authority/sense/journeys` | the routes recorded cases took | a record that kept its cases |
| `@variance-authority/sense/story` | the stories recorded cases left: reading, listing and comparing them | a case recorded under `VARIANCE_AUTHORITY_STORY` |
| `@variance-authority/sense/recorded` | what recorded runs reported: attempts, checks, durations, failures and traces | a record |
| `@variance-authority/sense/cargo` | recording a Cargo test suite | Cargo |
| `@variance-authority/sense/pytest` | recording a pytest suite | pytest |
| `@variance-authority/sense/jest-journeys` | finishing the journey files a Jest run leaves, and stitching several into one | a Jest run that recorded journeys |
| `@variance-authority/sense/jest-cache` | where Jest keeps its transform cache, for a host cache to carry | the project's own Jest |
| `@variance-authority/sense/distill` | what a test file loads and never enters | a record |
| `@variance-authority/sense/drift` | modules a run loaded that the import graph did not expect, and declared entry points | a record and an import graph |
| `@variance-authority/sense/grow-area` | where a suite can grow | a record |
| `@variance-authority/sense/grow` | whether a new case closes the gap it was written for | a record from before the case and one from after |
| `@variance-authority/sense/janus` | serving the base beside the change | a checkout with its history |
| `@variance-authority/sense/protection` | how strongly a suite protects a region, and how far that question goes before it stops | a record, and a checkout with its history |
| `@variance-authority/sense/source-index` | reading a repository's files into records, and copying, sharing and locking them | a readable checkout and the native addon |
| `@variance-authority/sense/published` | the sources an index publishes: `updateSourceIndex` brings them up to date and `readPublishedSources` reads them | a source index |
| `@variance-authority/sense/checkout` | a checkout's texts, commits and working tree, as git holds them | git and a checkout |
| `@variance-authority/sense/branches` | what landed on the mainline, and what other branches have not merged yet | git and a checkout with its history |
| `@variance-authority/sense/packages` | package boundaries: owners, cycles, tiers, layers, import rules and the globs they are written in | a source index |
| `@variance-authority/sense/code-map` | packages, layers, roles and file cycles in one map | a source index |
| `@variance-authority/sense/names` | the names a repository declares, classified, and who uses them | a source index |
| `@variance-authority/sense/declarations` | where each component a module declares is declared, for attribution | a source index |
| `@variance-authority/sense/orient` | what surrounds a file | a source index |
| `@variance-authority/sense/typescript` | the TypeScript project a repository declares, and which files use it | a checkout |
| `@variance-authority/sense/help-question` | a help question reduced to the one it repeats | nothing |
| `@variance-authority/sense/cache-root` | `cacheRootFor`, the checkout's cache directory, without loading the parser and resolver | a checkout |
| `@variance-authority/sense/checkout-path` | `checkoutPath`, a path asked about spelled the way the recording spells it, or why it is outside the checkout, without loading the parser and resolver | a checkout |
| `@variance-authority/sense/mutators.json` | the methods that change a collection in place: `length` and `order` for an array, `map` and `set` | nothing |
| `@variance-authority/sense/side-effects` | `declaresSideEffects(files)`, which of these modules their package's `sideEffects` names, the reading test selection uses | absolute paths |
| `@variance-authority/sense/memory-ceiling` | `guardMemory(command)`, called first by a program's entry: this process warns on stderr past half its memory limit and stops itself at the limit, `VARIANCE_AUTHORITY_MEMORY_LIMIT` MiB or 20 GiB, and a limit it cannot read exits 2 at once, all without loading the parser and resolver | the native addon; without it, nothing is watched |
| `@variance-authority/sense/rarity` | `rarityNative` and `saturationNative`, the ranking weights the addon defines, without loading the parser and resolver | the native addon |
| `@variance-authority/sense/read` | `readModule` when a module's source text already comes from a VFS, editor, or bundler | a file id and source string |
| `@variance-authority/sense/lock` | reading which packages an install changed between two revisions, and how they rest on each other | the lockfile's text at both revisions; nothing else, and no `node_modules` |
| `@variance-authority/sense/taint` | joining a second table of imports onto scanned records, and auditing it against the record | the records, and a table or a reader that produces the diff |
| `@variance-authority/sense/instrument` | transforming one module to add execution-presence probes | a module id and source string |
| `@variance-authority/sense/journal` | instrumenting your own build and recording what a driven page executed | a Vite-compatible build, and a driver that can evaluate in the page |
| `@variance-authority/sense/journey` | carrying one execution across processes, so a service's crossings join the subject that caused them | a service running Node, its own instrumented build, and a driver that sets a cookie |
| `@variance-authority/sense/record` | reading a record's sections and what each test file cost without Node, the reader the page `variance view` writes is bundled from | a record `rawRecord` unpacked, since a browser has no zstd |
| `@variance-authority/sense/page` | `reportPage(address)`, a page used by hand reporting what it ran to a watcher, one execution per load, click and submit | a browser, a build that placed the probes, and the address `variance watch` printed; without one it installs nothing |

## Related contracts

- [`docs/source-structures.md`](https://variance-authority.dev/docs/source-structures) and [`docs/execution-record.md`](https://variance-authority.dev/docs/execution-record) are the references for the structures this package reads and writes: primary keys, lookups, traces, and their costs.
- [`docs/source-index.md`](https://variance-authority.dev/docs/source-index) is the on-disk layout of the scan cache and the CI caching recipe.
- [`@variance-authority/core`](https://variance-authority.dev/reference/packages/core) turns records into relations and answers selection questions.

---

**[@variance-authority/sense](https://variance-authority.dev/reference/packages/sense)** is part of [Variance Authority](https://variance-authority.dev) — [documentation](https://variance-authority.dev/docs) · [GitHub](https://github.com/Variance-Authority/variance-authority/tree/main/packages/sense) · MIT
