# What visual review costs, and where Variance Authority cuts it

Estimate two costs separately. How many states will CI need to render?
How many differences will someone need to review? [Variance Authority](README.md)
can use [prior execution evidence](execution-record.md) to narrow the run
and a matching document and renderer to skip a paint. Budget for the
whole suite when the evidence cannot rule out any state. With
[attribution](attribution.md), a reported difference can name a component
and source line.

## Two bills, one count

The machine bill is a multiplication, and it is worth writing out because every
factor in it is a decision somebody made once and forgot:

```text
UI states × viewports × browsers × themes × builds
```

Forty stories at two viewports in two browsers under light and dark is 320
pictures per build. Every push pays for all 320, in CI minutes on your runners
or in the unit a hosted service meters. Most of those pictures are of states the
push did not touch, and the suite takes them anyway, because a screenshot tool
learns that nothing changed by taking the picture and comparing it.

The review bill is the same count after the comparison. Every difference that
survives to a person is a decision: open the image, find what changed, work out
whether anyone meant it. A design-token edit that repaints every surface turns
into hundreds of those decisions at once, each one correct and none of them
useful. A flaky state turns into the same decision every week. A team that
lives with this for a quarter starts approving in bulk, and a suite approved in
bulk has stopped testing anything.

Perceptual matching, pixel thresholds and a hosted review queue all read a
comparison that has already been captured, painted and billed, so they lower the
review bill and leave the machine bill where it was. A dependency graph prunes
earlier, but by what a story imports, and a component half your stories import
reruns half your stories. Cutting both bills means knowing what each state
actually ran, and spending at each step only on what is still in question:

```mermaid
flowchart LR
  accTitle: Where a screenshot tool and Variance Authority each spend
  subgraph A["A screenshot tool"]
    direction LR
    a1["every state"] --> a2["paint"] --> a3["compare pixels"] --> a4["a person reads every difference"]
  end
  subgraph B["Variance Authority"]
    direction LR
    b1["the lines you changed"] --> b2["states still in scope"] --> b3["reusable render?"] --> b4["paint"] --> b5["review with available attribution"]
  end
  b2 -. "ruled out by evidence" .-> s1["skipped"]
  b3 -. "matching inputs" .-> s2["settled, nothing painted"]
```

## Cheaper to run: only what ran the change

### A recorded run knows which states touch which lines

With [recording enabled](storybook.md#try-it), a Storybook run can keep
which regions each story executed. With approved baselines, a current
record and a local `origin/main` ref, ask which subjects the edit affects.

```bash
npm exec -- variance run --since origin/main
```

Check the reasons for any subjects left out. Missing or incomplete
evidence can require the whole suite. When the record is sufficient,
selection can be more precise than the import graph alone.
For example, three stories that mount one component can share an import
graph and take three different paths through it.
[`variance journeys`](journeys.md) prints what the record saw: the component's
`onClick` handler is where the three stories parted, one of them entered it and
two never did, and one branch was entered by none of them:

```text
app/src/components/CartCard.tsx  3 observers
  parted     function CartCard/onClick  51-58
    entered  story:cart-card--removing
    missed   story:cart-card--item, story:cart-card--verbose
  unentered  branch CartCard/empty  62-64
```

In this example, the recorded paths distinguish the story that clicked
from the other two. An import graph alone cannot. The last line shows
that none of the recorded stories entered the empty-cart branch. Add a
case for that path before relying on the suite to detect a regression
there.

The record is not a second thing to maintain. The probe is a plugin in the
build your tests already run against. Recorded runs on your main branch keep the
record current, and CI carries it between jobs in
[one cache step](cache.md#in-ci). Check the recorded commit against the
branch before assuming the record is current.

The same record narrows unit suites too, and that is where it has been measured
on public projects. A one-line edit, on unmodified forks of
[two open-source libraries](coverage-test-selection.md#what-it-saves-on-real-suites):

```mermaid
---
config:
  xyChart:
    height: 250
---
xychart-beta horizontal
  accTitle: Test files one one-line edit selects, by what reads the change
  x-axis ["Zod, package graph", "Zod, files that load it", "Zod, record", "Query, nx affected", "Query, files that load it", "Query, record"]
  y-axis "test files selected" 0 --> 210
  bar [201, 197, 6, 168, 149, 10]
```

On a suite of about three minutes, Variance Authority's own unit suite of 1,236
test files, recording at the default precision takes the whole run to 1.065×,
the median of three alternating rounds on an Apple M4 Max, Node 24, timing
`yarn vitest run` against
`yarn vitest run --config tools/uninstrumented.config.mts`. Zod and TanStack
Query are short suites of about ten seconds: recording cost them nothing
measurable and 1.16×, where classic coverage costs 1.36× and 1.34×, and on
TanStack Query the transform that places the probes is most of the difference.
Over sixty real
commits, 57% of Zod's test file runs and 93% of TanStack Query's were skipped. A unit
test is the cheap case: a visual state costs a navigation and a paint, so each
one skipped saves more, and your first run with `--since` counts its own skips.

Wherever the record cannot answer, the run widens and says why. It has two
documented blind spots: a branch no run has taken yet, which
`variance journeys` lists as `unentered`, and a result a memoizer handed back
from an earlier call. A stylesheet or a token file executes
nothing, so for those, with the file graph switched on, the run finds the
components whose imports reach the file and runs the states whose baselines
show them rendering one. [Running less of the suite](selecting.md) is the exact
contract, blind spots included.

### The DOM decides before a picture does

A state that does run is read first as a document: its DOM, the styles that
apply to it, a hash of each image and font it loaded. Reading that is much
cheaper than painting it. On [the todomvc example](instruments.md), in Chromium:

```mermaid
---
config:
  xyChart:
    height: 180
---
xychart-beta horizontal
  accTitle: Milliseconds to read one state's document, and to paint it
  x-axis ["read the document", "paint a screenshot"]
  y-axis "ms" 0 --> 60
  bar [3.0, 54.0]
```

A matching document digest and compatible renderer inputs can save a
paint. A change to the recipe or machine can require another paint even
when the markup is identical. The renderer can reuse
[one browser](better-tests.md#faster-dont-surrender-to-workarounds) over
the run.
Canvas, WebGL and video draw outside the document; a state built on one is
captured as a screenshot and pays for its picture every run.

## Easier to keep: each difference arrives answered

A reviewer needs to know what changed and where to look. If the capture
has ownership information and the build supplies a source location,
[attribution](attribution.md) can identify the component and line behind
a changed region. For example, a report can point directly to the control.

> **this region, inside `Toggle`, in `main → region "Todos" → list item 2 of 3`,
> written at `examples/todomvc/src/ds/components.tsx:107`.**

A reviewer reads that in seconds and knows who to ask.
[From a pixel to a line](attribution.md) says what each step needs from your
build.

### A rebrand is read once, not once per screen

Every difference has a kind: accessibility, geometry, style values (`token`),
text, or sub-pixel noise. You declare which kinds a group of states is under
test for, instead of how many pixels it may lose. A component story asserts on
everything. A route — a whole page at a URL — can assert that the page
assembles:

| A change | Component story | Route declared `layout` |
|---|---|---|
| The sidebar collapsed | reported | reported |
| A button lost its accessible name | reported | reported |
| The brand colour changed everywhere | reported | let through, and counted |
| Sub-pixel noise from the renderer | reported | let through, and counted |

A threshold absorbs anything small enough, including the collapsed sidebar; a
kind absorbs one sort of change however large it is, and the report counts
what each rule let through on every run. [Sensitivity](sensitivity.md) owns the
levels. On the component side, [Tribunal](../packages/tribunal/README.md), the
self-hosted review service, lists a build by cause: a
token edit that changed forty stories through `Button` is
one entry, `Button`, and the reflow it pushed
onto everything around it is counted once for the build.

### An unstable state gets a cause, not a retry

A retry hides an unstable state until next time, and a tolerance big enough to
absorb rendering noise is big enough to absorb a small real change. When a state
differs, Variance Authority reads it again, and each reading is evidence rather
than a second chance:

```mermaid
flowchart LR
  accTitle: How a differing state is read before it reaches you
  d["a state differs"] --> g{"again: same page, a moment later"}
  g -- "drifts" --> u["unstable on its own: an animation, a clock"]
  g -- "agrees" --> l{"alone: a fresh page"}
  l -- "differs" --> k["something an earlier test left behind"]
  l -- "agrees" --> r["a real change, named by component"]
```

Each answer reaches you as what it is, and [flakiness](flakiness.md) counts
them by component across runs. Nothing is ignored automatically at any count.

### The harness you have stays

Your Playwright specs, Storybook, served routes, jsdom unit tests under Vitest,
Jest or Rstest, Vitest browser mode and Rstest's Playwright fixture already put
the app into the states you care about. Variance
Authority takes the state from whichever of them set it up, and your
`toHaveScreenshot` assertions can keep running while you try it. There is no
second suite to keep in step with the first. [Add it to what you already
use](replacing.md) takes one harness at a time.

## Where to start

Pick one UI state that a harness you trust already sets up, and take it through
[your first run](start.md): a baseline you approve, then a second run that
reports it unchanged. Then build your application with the probe, record one run
of the suite, and the next pull request runs with `--since origin/main`: it
shows which states it skipped and why. [Gate a build on what
changed](gates.md) puts that run in CI beside the job you have now.
