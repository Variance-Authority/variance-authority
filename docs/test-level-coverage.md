# Test-level coverage

Ordinary coverage is a union: every region some test covered, with nothing left
recording which test covered it. **Test-level coverage keeps the relation that
union was folded from** — for each named test case, the regions of your source
that case walked — so a line answers *which tests walk me* rather than *did
anybody*. It is one axis added to a recording your suite can already make, and
it is what separates a question you can act on from a percentage you can only
watch.

## What you already believe this costs

On a suite of about three minutes, recording at the default precision takes the
whole run to **1.065×**: [Variance Authority](README.md)'s own unit suite,
1,236 test files and 14,020 tests under Vitest, runs in 192.6 s plain and
205.0 s recorded. Up to the last test the run takes 1.028×; the other 7 s is
the record written after it.
Each figure is the median of three alternating rounds after two warm-ups, on an
Apple M4 Max, Node 24. To reproduce it in a checkout of Variance Authority,
after `yarn install && yarn build`, time
`yarn vitest run --config tools/uninstrumented.config.mts` against
`yarn vitest run`.

Inside your tests, recording costs nothing measurable at any precision; classic
coverage does not:

| added to the time spent in tests | Zod | TanStack Query |
|---|---|---|
| `loads` — the modules each test file loaded | none measured | none measured |
| `entries` — the functions each case entered | none measured | none measured |
| `presence`, the default — the regions each case entered | none measured | none measured |
| classic coverage, `--coverage` with V8 — the union | **+12%** | **+37%** |

Under Vitest, recording places its probes as Vite transforms each
module and writes the record once the last test reports. On Zod, an 8.7 s run,
neither shows. TanStack Query is a 12.5 s run whose jsdom workers transform
many modules, so the transform is most of the difference, and it brings the run
to 1.05× at `loads` and 1.16× at `presence`, against
1.34× under classic coverage.

You have turned coverage on in CI, watched the suite get slower, and turned it
off again. That reflex is right, and it is the first thing to settle rather
than the last: a relation you record on every run is worth nothing if
recording it is the reason the suite stops being run.

The promise on the engine side is that coverage is free. V8 already keeps the
counters, Node exposes them through the inspector, and nothing rewrites your
code. The measured reality on two public suites, unmodified apart from the
configuration: Zod's 5,656 tests go from 8.67 s to 11.78 s under classic
coverage, and TanStack Query's 4,523 from 12.47 s to 16.72 s. That is
**+36% and +34%, on every run**, and what it buys is the union — a
percentage, and a file that cannot show which test covered anything in it.

**A third is not one cost, because a percentage is not a unit.** On a
ten-second suite it is three seconds: it slows an agent loop slightly and
nobody sensibly cares. On a suite of three minutes it is a whole minute
back per run, and a minute is long enough to be worth spending somewhere
that returns more than a percentage. On the suite that takes fifteen, you
never see the third at all — sharding hides it, the wall clock stays roughly
where it was, and the cost moves onto the bill instead. At that end classic
coverage is not slower. It is **a third more money, every run, forever**, for
a union.

A probe fires only when its code runs, so what you pay tracks what your tests
*ran*. The engine's counters are not fired but read, and the read hands back
every script the worker had open, whether a test went near it or not.

(Medians of five, each arm's caches warm, two warm-up rounds discarded, on an
Apple M4 Max, 64 GB, Node 26. The plain suite's own time in tests moves 6% to
8% from round to round. The seconds and the method are in [running less of the
suite](selecting.md#what-recording-costs-while-the-suite-runs).)

Per test, the gap stops being a percentage and becomes the reason this axis
does not exist in your pipeline. Getting it out of the profiler means reading
the native counters between every test rather than once at the end, and that
costs 2.1× to 2.7× on [a jsdom suite](selection-tanstack-query.md#what-the-recording-run-cost). Nobody pays that in CI, so nobody has the
relation in CI.

The second cost is the file, and it is the one that quietly decides whether a
thing survives contact with a build system. On three real projects, the same
relation spelled two ways measured:

- **Spelled the obvious way, it is 31 to 37 bytes per crossing.** One object
  per crossing, with field names, is 27.2 MB of sidecar next to a 0.3 MB
  record, against a CI artifact cap.
- **Spelled as a dictionary, it is about half a byte per crossing.** Interned
  sets and three parallel integer columns under run coding put the same
  906,578 crossings in **0.46 MB**.

That is most of the engineering in this feature, and it is what makes the
answer something a job uploads without thinking about it.

What it costs *you* is not what it cost us:

- **Our ratios are our suites'.** Under Vitest, a 12.5 s jsdom suite paid
  1.16× and a three-minute one 1.065×, and Zod nothing measurable: the
  transform weighs most where many modules meet a short run. How many
  modules your workers transform and how many regions a test crosses are
  properties of your code, not of the recorder, and a suite that spends most of
  its time in one hot module pays differently from one that spends it starting
  workers.
- **What those cycles buy is not a percentage.** It is the part worth putting
  on the other side of the comparison. A run under classic coverage ends with a
  number. A run under the recorder ends with a dataset that records which tests
  have been through which lines, and that is the input to running fewer of
  them next time.
- **Measure both halves on your own suite.** Measure the overhead the way
  those figures were made — five runs with the recorder, five without,
  compare the medians — and then a selected run against the full one.

## What the union throws away

A merged report gives a line one bit. The relation behind it gives that line a
list, and the two differ on every question worth asking:

| the question in front of you | a merged report | the relation |
|---|---|---|
| which tests ran this branch? | somebody | one case, and here is its name |
| which tests ran this other branch? | somebody | fourteen cases across nine files |
| what should I run after this edit? | nothing | the cases that have been through these lines |
| why do all these tests exist? | nothing | the six that cover this function, by name |
| what did my change land on? | a number that moved | the changed regions nothing covered |

The first two rows are the point. **A region one case alone covered has one
test to read for an assertion, and a region fourteen cases cross is a hub** — and
a coverage percentage reports the two identically, at 100%, forever. The number
is not wrong. It is a projection that answers a question nobody is asking by
the time they are looking at a specific line.

Two more distinctions survive the fold only if the axis is there. A case that
was inside a region **only while its module was evaluating** was present rather
than exercising anything, so it is counted apart from one that called in. And a
region **recorded but covered by nobody** is a different statement from a line
in no recorded region at all: the first is a hole, the second is a coordinate
the recording never measured.

## Which test statement first ran a region

Knowing which test ran a function leaves another question: which statement of
that test ran it? **Cadence records the line of the test statement that first
ran each region**.
The recorder inserts recording calls between the statements of your tests and
hooks; you keep writing the test as you do today.

For this test body, suppose `priceCart` and `submitOrder` are recorded functions:

```ts
it('submits an order', () => {
  const total = priceCart(cart);
  submitOrder(cart, total);
  expect(priceCart(cart)).toBe(total);
});
```

The first calls record this attribution, with lines counted from the example's
first line:

| Recorded region | First test statement that ran it |
| --- | --- |
| `priceCart` | line 2, `const total = priceCart(cart)` |
| `submitOrder` | line 3, `submitOrder(cart, total)` |

The call on line 4 runs `priceCart` again. Its region stays attributed to line
2: cadence records the first statement, not every visit. A hook's work is
marked as a hook's, so you can separate setup from the case's own actions.
When the case itself also runs a region a hook ran, the case's statement takes
precedence.

This recording is on by default under Vitest, Jest, Rstest and Playwright;
a custom runner can record it too. The [runner
reference](../packages/sense/README.md#record-which-test-line-reached-a-region)
explains setup, which test bodies it can transform and `cadence: false`.
Playwright records which spec statement ran each region of the page. Its
[runner reference](../packages/playwright-test/README.md#record-which-spec-line-reached-each-region)
explains recording across navigation. A case recorded without statement lines
has no attribution to read; it is not a case whose statements ran nothing.

Under Vitest, Jest and Rstest the same recording times the case's own
statements on the real clock and keeps every one: each line and how long it
took in microseconds, with a loop's runs summed and hooks left out. `variance
ask slowest-tests` prints the slowest under each case it lists, when it held a
millisecond or more, with its share of the case, so a slow test points at the
line to read first. Beside each statement the recording keeps what surrounded
it as it ended: the machine's load and free memory, the test process's resident
memory, and the nodes it added to a jsdom or happy-dom page. Those figures say
whether the product, the test or the machine was under pressure on that run.
Each is one reading, and nothing selects, caches or judges a test by it.

Use those lines to connect the regions in [coverage
composition](own-fewer-tests.md#connect-the-regions-to-test-statements) to the
actions of a flow test. To read every visit in order, including repeats, record
a [test story](test-stories.md#why-the-journey-has-no-order).
Statement attribution is what this run observed: asynchronous work can be
attributed to a different statement on another run. A statement that moves
with the outcome is read, not set aside: on a test that fails on some runs,
`variance story --compare outcome` lists each region charged to another
statement on every failing run than on every passing one, from the runs the
record keeps. It does not prove which
assertion checks the region, and [test
selection](coverage-test-selection.md) reads the covered regions, not their
statement lines.

## You have seen this relation before

If you have used [Wallaby.js](https://wallabyjs.com/) you have already watched
it work. It instruments your source, keeps the matrix of which test covered
which region, and re-runs the minimal affected set as you type; per-test
coverage is not a new idea, and that is the deepest work anyone has done on it.

What has been missing is not the relation. It is a copy of the relation that
outlives the session that produced it. Wallaby's index belongs to a live editor
world on one developer's machine, kept valid from keystroke to keystroke — it is
not something a reviewer opens, a CI job reads, or an agent holding a patch can
query, and it is not available to the person who never ran the suite. Test-level
coverage here is the same relation written down: a file an ordinary run emits,
that anything downstream can read without running anything itself. One
developer's editor holding an index of which tests walk a line is a good day.
The build holding the same index is a different class of thing, because every
decision below depends on someone other than the author being able to ask.

## What it changes

**Reviewing a change.** Point the relation at a diff and it reports every
changed region with the cases that covered it, and counts the two findings a
percentage cannot state: the regions nothing covered, and the regions one case
alone covered. That is [reviewing a change against what the code
did](agent-code-review.md).

**Deciding which tests to keep.** Point it at a line and it hands back the
named cases that walked it. Six tests covering one function is where *why do
all of these need this code* starts having an answer, which is [own fewer
tests](own-fewer-tests.md). Coverage shows that the tests crossed the same code,
not that they protect the same promise; [on testing](on-testing.md#coverage-opens-the-question-it-does-not-close-it)
explains why that distinction controls any reduction.

**Making one test smaller.** A test's own crossings are the files it covered,
and the ones it covered without ever addressing anything in them are candidates
for a smaller boundary — the reading behind [distilling a
test](distill.md).

## The process

**Record it once.** The recorder for your runner wraps the configuration you
already have and keeps its plugins, setup files and reporters. [Supported
frameworks](supported-frameworks.md#record-which-tests-ran-each-line) gives each
runner's package and wrap.

**Run the suite the way you run it.** No separate coverage pass, no second
command, and the file-level snapshot the same run writes does not depend on the
case axis — so whatever reads it in CI does not change.

**Ask.** From a shell, about a place:

```bash
variance covering --file src/cart/total.ts --line 14
variance covering --file src/cart/total.ts --function applyDiscount
variance covering --since main
```

**Re-record when the tree moves.** A region is a range of lines in the text the
suite ran over, so the index's coordinates belong to the commit it was recorded
at, and the `--since` reading measures from that commit for this reason. For the
test files it names, `covering` prints whether they ran over your source file as
it is now, as it is at the diff's base, or as another text, and when that run
landed. Only a run over the file as it is now is evidence about your change. At 1.065× on a three-minute suite,
and 1.16× on a 12.5 s one where classic coverage takes 1.34×, there is no budget
argument against recording on every run, which is the cadence this needs.

**Fold shards, don't fold axes.** A suite split across machines ends with one
index per shard, and folding them produces the union the unsharded run would
have written.

## A bit of the technology

**A probe, not a profiler.** The recorder emits a counter write at each region
as your code is transformed, so what you pay tracks what your tests *ran*. The
engine's own coverage is not fired but read, and the read hands back every
script the worker had open — which is why reading native counters *per test*,
the only way to get this axis out of the profiler, costs 2.1× to 2.7× on a
jsdom suite and the probe costs nothing measurable inside the tests.

**A region is a block, not a line.** What gets an id is a lexical block — a
function, a branch arm, a loop body, a handler — and what identifies it is its
address in the module's tree rather than its place in the module's text. So
inserting a function above it renumbers everything and retires nothing: a
crossing is dropped only when the new text has no region at that address. Line
numbers are coordinates *into* the recorded text, not the thing recorded.
The rows keep a crossing through an edit by that address, and a digest per
region catches a mispair. The case axis holds no digest, so it follows the edit
itself: a region the `git diff -U0` hunks leave alone keeps its cases at the
lines the hunks place it, and a region they touch keeps its cases too. Where the
edit changed what that region runs, those cases ran a text that is no longer
there: `variance select` runs them for a change to the region, and `covering`
prints that which case ran it is not known.
[Identity under an edit](execution-record.md#identity-under-an-edit) walks
through each kind of edit.

**A crossing is a pair.** One row is *this case covered this region*, and the
index is those pairs and nothing else: three parallel integer columns, sorted
case-major, delta-coded and run-compressed. Sorting case-major is what makes
the run coding pay — a case's crossings arrive together, so the case column is
a handful of runs rather than a million values. The sizes at four scales are in
[addressing scale](scale.md#the-per-case-index).

**The case axis is a sidecar.** It is written beside the record rather than
into it, so the shared durable record CI hands between jobs stays file-level. A
case axis over every region of a very large repository costs several times the
record's size, and as a second file it is a second upload that a job which only
selects files does without. Over the recording you run locally it is a fraction
of a megabyte.

## What it still does not show

Execution records where a case went, never why the trip was worth taking. A test
with no assertions produces the same crossings as one that checks everything,
so fourteen cases on a region is the beginning of a question and not a verdict
on it.

There is no percentage here to put a threshold on, and that is a position
rather than a gap: a threshold over this relation would be a number that moves
when tests are added and shows nothing about which region is standing on one
witness. The two findings are counts of named places, and a named place is
something you can open.

Crossings are whole-test. A region covered during a test's setup and a region
covered by the behaviour under test are both that test's crossings; the
phase-level reading is authored structure, which is [Eyes](eyes.md), and
`variance distill` is where the two are joined.

Nor does a crossing record the state the test ran under: a test whose mock
returns discounted prices and one whose mock returns full prices cover the same
line. A test that records the state it ran under has it on its row as a
[case precondition](case-preconditions.md), and `variance covering --where`
keeps the tests that ran under one.
