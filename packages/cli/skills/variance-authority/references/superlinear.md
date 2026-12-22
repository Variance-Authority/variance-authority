# Work that outgrows its input

Read this when a story marks a function as growing faster than its input, or when
something gets slower faster than the thing it works on gets bigger, in
JavaScript or Rust. Each case
named below is a scenario of [`cases/superlinear-case`](https://github.com/Variance-Authority/variance-authority/tree/main/cases/superlinear-case):
problems recorded against the code before their fix, and negatives.
Its gate prints how often each detector is right today. A case not yet a scenario
names its command instead. For the steps that follow
a confirmed case, from timing to a held gain, read
[from a repeat to a faster program](make-it-faster.md).

## Find it

Ask on the stories the suite already left before you write anything. Tests
hand code inputs of many sizes in ordinary runs, and each detector reads that
spread: `--growth` compares calls handed lists of different lengths, from any
tests, and `growing` reads the later calls of one run against the earlier ones.

| Ask | Marks | What it misses |
|---|---|---|
| `--amplifiers`, a callee `growing` | a caller whose calls to one callee multiply within one run of it as the size grows | work inside one function, with no call to count |
| `--amplifiers`, a callee `quadratic` | the same, read across the sizes of one test whose visits each call rise at every size | the same; a test run at one size, which it names to scale instead |
| `--amplifiers`, a callee `driven by the runner` | the same comparison for a callee no instrumented function calls: the test's own loop, even through a getter (`jsdom-tags`), as a benchmark does (`dispatch-driven`): the work is quadratic if the application calls as often on one input. Or a library the run did not instrument, calling for the application (`listening-rows`): it is quadratic already | who made the calls, and whether they share one input: read the test |
| `--repeats --name <largest size>`, its first row | the loop that ran the most work | nothing on its own: it always names a loop, so it ranks and does not judge |
| `--growth` | a function that did more work than the list it was handed | anything whose size is neither a list handed to it nor a test family's, such as a count of appends (`jsdom-tags`), and stories cut short (`partial`, `clipped`) |
| `--growth`, a round that `took longer` | a round of one test family whose time rises with the rounds while its visits a round stay flat: a builtin or unrecorded code under it (`spread-reducer`) | a round of under 2 ms in all at the most rounds; a constant factor that does not grow (`immer-integer-keys`); a loop of under about 512 visits; Rust stories and browser page stories, which keep no clock |

Ask all three. A place two of them name is where to start.

Scale a test only where the answer says the runs gave too few sizes: an
`--amplifiers` row `unproven`, whose `scale` lines name the test to run at more
sizes, or `--growth`'s count of functions handed lists of one length only, or of
a family with no size, where `variance covering --file <f> --function <name>`
names the tests that ran the place. Then record that one test at sizes that
double, such as 10, 20, 40 and 80, from one body (`it.each`, or a macro in Rust),
and ask again. A place the answers name with no such line was sized by the runs
it has.

### In Rust

A Rust test tells its story when the run is asked for one:

```bash
VARIANCE_AUTHORITY_STORY=1 npx variance cargo --suite unit
```

Its story holds each function's and closure's entry and each round of a loop's
body, and no values. So `--amplifiers` and `--repeats` read it as they read a
JavaScript one, and `--growth` has no list lengths to compare: it reads a Rust
test only through a family's size, from three tests or more of one macro or one
parameterised body, which the line tables give one line of one file. Only the test's own
process is told; each thread's work is read after the last thing that thread
ran, not under the code that handed it over; a story past 2^28 blocks is partial,
and `--amplifiers` marks nothing in it; and code your profile optimises loses the calls it inlined. [Record a story of each
test](https://variance-authority.dev/docs/rust-reference#record-a-story-of-each-test) holds
the rest.

## Confirm it

1. **Read the visits at doubling sizes.** `variance story --file <f> --repeats`, with
   no name, lists every story of the file with its visits. With visits v at sizes n,
   2n and 4n, the slope is k = log₂((v₄ₙ − v₂ₙ) / (v₂ₙ − vₙ)): differences cancel the
   fixed cost of loading the code. k ≈ 1 is linear, k ≈ 2 is a loop in a loop, and
   k ≈ 3 a loop in a loop in a loop. The slope is the whole test's, so a test that
   calls linear code n times on n items reads 2 (`page-changes`): read the slope of
   the marked callee's own calls each run and visits each call before you believe it.
   Under `driven by the runner` both rise by definition: ask whether the calls share
   one input.
2. **Time it, outside the recorder, at sizes large enough.** A slope read at small
   sizes is the fixed cost's. jsdom's `childNodes` read 1.0 up to 800 children and
   2.0 from 1,600; Testing Library's tree at depth 400 → 800 read 2.1. Double until
   two steps in a row agree.
3. **Find the place in that time.** A slope of the whole call can be one callee's:
   time the callee alone at the same sizes.

Visits count the work of code the recording placed, in JavaScript or Rust. Two
costs never show:

- **A cost in the engine.** Immer's copy of an integer-keyed record took 67 µs
  where 1 µs would do, and its visits and its slope were linear. Only a timing
  against a control finds it.
- **A process, a git call or a fetch for each item.** The story counts the call
  that starts it, a few visits, and nothing of what it waits for. The calls grow
  with the items one for one, so no detector marks them. `variance view
  --concurrent` read each of its 241 kept mainline commits' records from the
  share, a fetch and a read each: 904 s on the first run in a new worktree,
  275 s of it CPU, and no mark. Look for it where a command's time
  passed is far beyond its CPU time, or where a profile shows `spawnSync` or a
  child process: count the processes per item at two sizes, with
  `GIT_TRACE2_EVENT` for git or the system's process tracer for the rest.

## A mark that is false

| Class | How it looks | How to recognise it | Case |
|---|---|---|---|
| A new input for each call | `--amplifiers` says a row is `driven by the runner` | The test hands each call an input of its own, so no call pays for the others. A store or list built once before the loop is the real case (`dispatch-driven`) | `page-changes` |
| A callee of constant cost | a callee called many times, marked | Its visits per call stay flat, or shrink, as the size doubles | `arm-name` |
| Calls each run flat | a callee whose calls per run do not grow, marked | Count the calls per run at each size: the same, so the square is across tests | `role-rows` |
| Recursion | a function marked as its own callee | Each level does its own share; the visits of the whole are linear | none yet |
| A fixed term read from two sizes | `--growth` marks a function beyond its list by a constant | The visits are an + b: 72 at 10 and 152 at 20 is 8n − 8. A third size shows it | `pieces-of-after` |
| Bigger inputs per call | a function whose later calls take longer | Each call is linear in its own input; the input grew, not the work | `set-columns` |
| A deferred flush | an O(1) add whose next call does the last one's work | The work moved, it did not multiply: total visits linear | `case-lines` |
| Bounded | a loop with a high count | It stops at a budget whatever the size; visits flat | `bounded` |
| Amortised | a cache refilled now and then | Visits per call flat across doubling sizes | `run-cache` |
| n log n | a sort and a sweep | The slope reads 1.0 to 1.1, and does not rise as the sizes double | `region-states` |
| A memoised edge | a caller marked through a helper that answers from a cache | The helper's own visits stay flat; the real loop is a sibling call | `blocks-around` |
| A ranking's first row | `--repeats` names a loop that only ran the most | Its visits are linear: the most is not the fastest-growing | `role-depth` |
| An engine slow path | a timing grows faster than its visits | No mark at all; it is a constant factor that a slope of the visits cannot see | `immer-integer-keys` |
| A process for each item | a command slower than its CPU time, the processes it starts or the requests it sends rising with the items | No mark at all: each call is a few visits, and its cost is in another process or on the network | `variance view --concurrent` |

## What fixed it

| Pattern | The case |
|---|---|
| Build an index or a group once, then look up | Testing Library grouping its role selectors by element name |
| Read once for many | `nearTests` reading the record once for every changed file, not once per file |
| Cache per query | Testing Library keeping each subtree's inaccessibility for one query |
| Keep a count instead of rebuilding | jsdom answering `childNodes.length` from the count the node keeps |
| Follow the rare key, not every holder | `piecesOf` following only the keys few stories share |
| Copy through the engine's fast path | Immer copying an integer-keyed record with `Object.assign` instead of a spread |

After the fix, record the same sizes again: the slope is 1, and the mark is gone.

## Never add at scale

Each of these is one step for each item of something a large repository has
hundreds of thousands of, or every commit of. A change that needs one needs a
different question instead:

- **A read of history for each commit**: a fetch, a `git log` or a record read per
  mainline commit. Read one window at once, or not at all.
- **A mirror for each worktree**: a copy, an index or a status scan of every
  worktree. Read each within the files asked about, or read the one asked.
- **Every pull request or every branch**: a listing walked whole. Ask git or the
  forge for the ones that touch what is asked, and leave out branches not
  committed to within a bounded window of time.
- **A list as long as the repository, held item by item in a script language**:
  every file, every commit. Keep it where it is produced, in git or a native
  module, and hand the script the page, the first rows or the count.

## Add a confirmed case

A case confirmed by timing at sizes that double becomes a scenario of
`cases/superlinear-case`, recorded against the code before its fix, so the gate
counts whether each detector names it, one no detector marks included, as
`immer-integer-keys` is. Its pattern goes in
[what fixed it](#what-fixed-it), and a mark it showed to be false goes in
[a mark that is false](#a-mark-that-is-false).
