# Work that outgrows its input

Read this when a story marks a function as growing faster than its input, or when
something gets slower faster than the thing it works on gets bigger. Each case
named below is a scenario of [`cases/superlinear-case`](https://github.com/Variance-Authority/variance-authority/tree/main/cases/superlinear-case):
ten solved problems recorded against the code before their fix, and ten negatives.
Its gate prints how often each detector is right today. For the steps that follow
a confirmed case, from timing to a held gain, read
[from a repeat to a faster program](make-it-faster.md).

## Find it

Record one test at four sizes that double, such as 10, 20, 40 and 80, as four tests
of one file that share their body, then ask each detector of that file:

| Ask | Marks | What it misses |
|---|---|---|
| `--amplifiers`, a callee `growing` | a caller whose calls to one callee multiply within one run of it as the size grows | work inside one function, with no call to count |
| `--amplifiers`, a callee `quadratic` | the same, read across the sizes of one test whose visits each call rise at every size | the same; a test run at one size, which it names to scale instead; and a callee the test calls itself, even through a getter (`jsdom-tags`), whose loop the test made |
| `--repeats --name <largest size>`, its first row | the loop that ran the most work | nothing on its own: it always names a loop, so it ranks and does not judge |
| `--growth` | a function that did more work than the list it was handed | anything whose size is not a list handed to it, such as a count of appends (`jsdom-tags`), and stories cut short (`partial`, `clipped`) |

Ask all three. A place two of them name is where to start.

## Confirm it

1. **Read the visits at doubling sizes.** `variance story --file <f> --repeats`, with
   no name, lists every story of the file with its visits. With visits v at sizes n,
   2n and 4n, the slope is k = log₂((v₄ₙ − v₂ₙ) / (v₂ₙ − vₙ)): differences cancel the
   fixed cost of loading the code. k ≈ 1 is linear, k ≈ 2 is a loop in a loop, and
   k ≈ 3 a loop in a loop in a loop. The slope is the whole test's, so a test that
   calls linear code n times on n items reads 2 (`page-changes`): read the slope of
   the marked callee's own calls each run and visits each call before you believe it.
2. **Time it, outside the recorder, at sizes large enough.** A slope read at small
   sizes is the fixed cost's. jsdom's `childNodes` read 1.0 up to 800 children and
   2.0 from 1,600; Testing Library's tree at depth 400 → 800 read 2.1. Double until
   two steps in a row agree.
3. **Find the place in that time.** A slope of the whole call can be one callee's:
   time the callee alone at the same sizes.

Visits count work in JavaScript. A cost in the engine does not show: Immer's copy of
an integer-keyed record took 67 µs where 1 µs would do, and its visits and its slope
were linear. Only a timing against a control finds it.

## A mark that is false

| Class | How it looks | How to recognise it | Case |
|---|---|---|---|
| The runner is the caller | `--amplifiers` names the test's own loop as the caller | The test chooses both how often to call and how big each input is. Count the calls of one run of the callee: flat | `page-changes` |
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
