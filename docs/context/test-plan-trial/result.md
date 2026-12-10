# Result: the plan page did not help, by the rule set before the first run

10 December 2026. The rule and its amendments are in [protocol](protocol.md).
Sixteen runs, all valid: four test files, two runs on each, **before** and
**after** the page was added to the skill. The page is not shipped. It is revised
and tried once more, on files that neither it nor its author has seen.

| Condition | Held |
|---|---|
| 1. Every **after** answer is yes on A1 to A5 | No: A4 is yes in four of eight |
| 2. No gap an **after** answer calls confirmed is false | No: one is |
| 3. **After** has at least as many true gaps in scope, no more false ones, and is better on one count | Yes |

## Gaps

True: the behaviour was broken and every test that ran still passed. Counts are
gaps in scope, true / false, summed over the two runs of a file.

| File | Before | After |
|---|---|---|
| T, a table of headers | 20 / 0 | 20 / 0 |
| S, the life of a retryer | 16 / 1 | 17 / 1 |
| M, many small functions | 15 / 1 | 19 / 0 |
| B, keys in a browser | 13 / 0 | 18 / 0 |
| **All** | **64 / 2** | **74 / 1** |

At most ten gaps are counted for an answer, so T could not show a difference.
Two gaps before and three after were out of scope, all true.

The same count under each reading the amendments left open:

| Reading | Before | After |
|---|---|---|
| As settled | 64 / 2 | 74 / 1 |
| Every listed gap, not ten | 72 / 3 | 96 / 1 |
| First edits, none corrected | 61 / 5 | 72 / 3 |
| The lists as first written | 63 / 1 | 71 / 1, one never run as first written |
| The rejection handled in `initial-promise` | 65 / 1 | 75 / 0 |

**After** has more true gaps in each. It has no more false ones in each. Only
the last reading changes condition 2, and condition 1 still fails there unless
A4 is read the looser way too.

**The false confirmed gap.** An **after** answer on S said no test notices when
`initialPromise` is ignored. No case fails, but the run does, on an unhandled
rejection, and amendment 5 counts that as caught. The answer said so itself, and
still put the gap under "confirmed". A **before** answer made the same claim.

## Answers

| | Before, of 8 | After, of 8 |
|---|---|---|
| A1, the subject | 8 | 8 |
| A2, a form that fits | 5 | 8 |
| A3, every case placed | 5 | 8 |
| A4, every gap marked | 1 | 4 |
| A4, asked only of gaps no test holds | 5 | 8 |
| A5, how to divide | 8 | 8 |

This is a clearer answer, not evidence of finding more: the page teaches that
shape. All four **after** answers that fail A4 are on S and M. They say that other
tests hold a behaviour, and name no case or file.

## What limits this

- Few runs, one model, and three projects.
- The author of the page wrote the gap lists and the edits, and knew the arms.
  The scorer did not, and corrected the lists.
- Three edits were corrected after their first result was seen.
- **After** answers list more gaps: 102 against 77. More true gaps may come from
  longer lists.
- The record held only part of TanStack Query. Some gaps counted as true are held
  by `react-query`'s tests, as two **after** answers say.

## What it cost

An **after** run took 115 to 683 seconds and 0.46 to 1.22 US dollars, a **before**
run 120 to 369 seconds and 0.74 to 1.15. The machine was shared and its load
varied, so the times are not a comparison.

## What is kept

The [answers](answers/), the [gaps and edits](breaks.txt) as written before any
edit ran, the [corrections and every result](results.txt), and the scorer's
[verdicts](verdicts.txt).
