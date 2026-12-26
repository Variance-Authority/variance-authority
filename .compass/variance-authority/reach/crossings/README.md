# Crossings

«repository»

## Responsibility

Keeps the record of which tests entered which region of instrumented source, and
answers the questions taken from it.

## Bounded context

[Reach](../../DOMAIN.md#reach)

## Inputs and outputs

In: the region inventory the transform produced; the ordinals each observer
entered, from a runner's task tree or from a driver draining a realm; whether
each observation was whole; the files whose identity that observation depended
on; what is known of the Node programs each test file started, that nobody
watched included; the commit the recording stands at; and the run's time, its
install and the digests of the uncommitted texts it ran over. Out: the record itself, and the
answers taken from it — which observations entered a changed region, which
regions two observers parted over, which regions nobody entered at all, how much
of what a test can statically reach it actually enters, which named tests
reached a line, how a case's readings differed between runs over the same
code, and when and over which text each of them last ran.

## Depends on

- [`instrument`](../instrument/README.md) — the inventory that gives an ordinal
  a name, a span and a digest
- [`journey`](../journey/README.md) — one row per **subject** where the
  execution spanned more than one process
- [`source-scan`](../source-scan/README.md) — what a test file can statically
  reach, for the deviation measure
- [`runtime`](../../runtime/README.md) — the witnessed **crossings** a driver or a runner reports

## Used by

- [`selection`](../selection/README.md) — which observations entered a changed
  region, which were whole, and which changed files the record has nothing to
  say about
- [`story`](../story/README.md) — the regions a visited ordinal names, read from
  the record the story was taken beside

## Boundary

A **crossing** is one step of a **journey**, attributed to a test file rather
than a test case, and no call-stack depth is recorded with it: attributing to cases would let a selector exclude
individual cases, which it refuses to do, and capturing a stack at every probe
would cost far more than instrumentation is kept inside. The point query that
answers named tests by depth reads an index supplied by some other collector.

An edge no execution witnessed is absent rather than impossible. A truncated
recording is dropped from the pool rather than counted as a miss, everywhere:
an incomplete observation can never justify an exclusion and never manufactures
a parting between two observers. A run recorded whole speaks for the observers
it recorded and for no others — a **subject** the record never held is unknown,
and a module the transform could not parse holds a row with no regions, which is
the one case where the record holds a path and still knows nothing about it.
Recorded evidence and unparsed silence are opposite answers and are returned
separately.

The unit of a change is the line, in the coordinates of the diff's own base
revision. A hunk header is not the change: charging the context lines printed
around an edit would select the tests that entered the lines a reader was shown.
Each changed line is answered by the narrowest recorded region containing it and
the selection is their union; a line no region covers widens to the whole module.

Evidence is retired rather than overwritten. A test file's observations are tied
to one fixed set of preconditions, and changing a precondition starts a new
generation for that file: what it inherited is retired, and a partial new
generation cannot on its own justify excluding the file. A precondition the held
observations never named is no change to them: another project of the file brings
its own. The record carries the
commit it was made at and, for each test file, the commit and the landing of the
run that last finished it: its time, its install and the texts it ran over that
the commit does not hold. That is the whole of its position; nothing walks
lineage or scores a distance, and a recording that cannot say where it stands
has nothing to diff against, so its holder selects by imports.

A file a **subject** showed and no code names — a document read at build time,
a string bundled as text — has no region to cross. The element that shows it
names it in `data-variance-reads`, and the driver records each named file as a
precondition of that **subject** alone, at file grain: the attribute is
production markup with no runtime, read only inside the photographed roots.

## Implementation coordinates

- `packages/sense/src/test-selection/coverage.ts` — the logical model of the record
- `packages/sense/src/test-selection/record-execution.ts` — `recordExecution`, the join
  between an inventory and the ordinals a driven realm reported
- `packages/sense/src/test-selection/visited.ts` — which path each region ran
  on, noted by the page; `packages/playwright-test/src/visited-paths.ts` lays it
  on the paths the browser reports; `case-visits.ts` and `native/src/case_visits.rs` keep them
  per case
- `packages/playwright-test/src/asked-endpoints.ts` — which endpoints of its own
  origin a case's pages asked and who answered, as the browser says;
  `case-endpoints.ts` keeps them per case, and no selection reads them
- `packages/sense/native/src/record_coverage_layer.rs` — how one run is laid
  over the record, and where evidence is retired
- `packages/sense/native/src/record_combine.rs` — `combineRecords`, the one fold
  of N shards' records into the record an unsharded run would have written;
  `packages/sense/record-layout.json` is the format's constants, read by both
  sides
- `packages/sense/src/test-selection/commit.ts` — where the record stands, and
  the honest absence when there is no answer
- `packages/sense/src/test-selection/divergence.ts` — `journeyDivergences`: one
  module, two observers, and not the same path through it
- `packages/sense/src/test-selection/deviation.ts` — what a test file can reach
  against what it enters
- `packages/sense/src/test-selection/reverse.ts` — `coveringTests`, the
  runner-independent point query
- `packages/sense/src/test-selection/unentered.ts` — the regions on a range no
  case entered, and the one sentence every answer says about them
- `packages/sense/src/test-selection/format.ts` — interned paths and a
  compressed-sparse-row region-to-test relation
- `packages/reads/src/index.ts` — `reads`, the props an element spreads to
  name the files it showed
- `packages/sense/src/test-selection/case-lines.ts` — per case, the test line
  that first reached each region it crossed, stored as runs over the regions
- `packages/sense/src/test-selection/case-readings.ts` — `layReadings` and
  `readingsOf`: a case's earlier readings over unchanged module texts, kept
  beside the newest as what each read otherwise, and the newest as what it read
  otherwise than the case index, so a reader can set a failing run against a
  passing one; the native `case_readings_lay.rs` lays and reads them over the
  region walk in `case_regions.rs`, and `record_parts.rs` folds them across
  shards

## Diagram

```mermaid
flowchart TB
  INST[instrument] -->|region inventory| CROSS[crossings]
  RUN[runtime] -->|witnessed crossings| CROSS
  JRN[journey] -->|one row per subject, across processes| CROSS
  SCAN[source-scan] -->|what a test can statically reach| CROSS
  CROSS -->|entered, whole, unread| SEL[selection]
  CROSS -->|the regions a visit names| STORY[story]
```
