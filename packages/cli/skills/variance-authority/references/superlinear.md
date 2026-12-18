# Work that outgrows its input

Read this when a story marks a function as growing faster than its input, or when
something gets slower faster than the thing it works on gets bigger. The cases
below were measured on twenty scenarios: ten of them were solved problems recorded
against the code before their fix, and ten were marks that turned out false. The
inventory that runs them is [`cases/superlinear-case`](../../../../../cases/superlinear-case/README.md).
For the steps that follow a confirmed case, from timing to a held gain, read
[from a repeat to a faster program](make-it-faster.md).

## Find it

Record one test at four sizes that double, such as 10, 20, 40 and 80, as four tests
of one file, then ask each detector of that file. On the inventory, what each one
marks:

| Ask | Marks | Of the real places it marked | Solved cases it found | What it misses |
|---|---|--:|--:|---|
| `--amplifiers`, a callee `growing` | a caller whose calls to one callee multiply as the size grows | 8 of 8 | 6 of 10 | work inside one function, with no call to count |
| `--amplifiers`, a callee `quadratic` | the same, read from one size | 11 of 18 | 8 of 10 | the same; and see the false classes below |
| `--repeats`, first row of the largest story | the loop that ran the most work | 9 of 10 | 9 of 10 | nothing on its own: it always names a loop, so it ranks and does not judge |
| `--growth` | a function that did more work than the list it was handed | 4 of 5 | 4 of 10 | anything whose size is not a list handed to it, such as a count of appends, and stories cut short (`partial`, `clipped`) |

Ask all three. A place two of them name is where to start.

## Confirm it

1. **Read the visits at doubling sizes.** `variance story --file <f> --repeats`, with
   no name, lists every story of the file with its visits. With visits v at sizes n,
   2n and 4n, the slope is k = log₂((v₄ₙ − v₂ₙ) / (v₂ₙ − vₙ)): differences cancel the
   fixed cost of loading the code. k ≈ 1 is linear, k ≈ 2 is a loop in a loop, and
   k ≈ 3 a loop in a loop in a loop. On the inventory every real case read 1.5 or more
   and every false one 1.0.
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

| Class | How it looks | How to recognise it |
|---|---|---|
| The runner is the caller | `--amplifiers` names the test's own loop as the caller | The test chooses both how often to call and how big each input is. Count the calls of one run of the callee: flat |
| A callee of constant cost | a `quadratic` callee called many times | Its visits per call stay flat, or shrink, as the size doubles |
| Calls each run flat | `quadratic` on a callee whose calls per run do not grow | Count the calls per run at each size: the same, so the square is across tests |
| Recursion | a function marked as its own callee | Each level does its own share; the visits of the whole are linear |
| A fixed term read from two sizes | `--growth` marks a function beyond its list by a constant | The visits are an + b: 72 at 10 and 152 at 20 is 8n − 8. A third size shows it |
| Bigger inputs per call | a function whose later calls take longer | Each call is linear in its own input; the input grew, not the work |
| A deferred flush | an O(1) add whose next call does the last one's work | The work moved, it did not multiply: total visits linear |
| Bounded | a loop with a high count | It stops at a budget whatever the size; visits flat |
| Amortised | a cache refilled now and then | Visits per call flat across doubling sizes |
| A memoised edge | a caller marked through a helper that answers from a cache | The helper's own visits stay flat; the real loop is a sibling call |
| A ranking's first row | `--repeats` names a loop that only ran the most | Its visits are linear: the most is not the fastest-growing |
| An engine slow path | a timing grows faster than its visits | No mark at all; it is a constant factor that a slope of the visits cannot see |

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
