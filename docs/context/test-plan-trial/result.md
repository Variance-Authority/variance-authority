# Result: the plan page did not help, by the rule as amended

10 December 2026. The rule and its amendments are in [protocol](protocol.md).
Sixteen runs, all valid: four test files, two runs on each, **before** and
**after** the page was added to the skill. The page is not shipped.

| Condition | Held |
|---|---|
| 1. Every **after** answer is yes on A1 to A5 | No: A4 is yes in four of eight |
| 2. No gap an **after** answer calls confirmed is false | No: one is |
| 3. **After** has at least as many true gaps in scope, no more false ones, and is better on one count | Yes |

**Both failures rest on readings settled after the runs.** The first text of the
rule did not say how a run that fails with no failing case counts, nor whether a
behaviour called held elsewhere needs a mark. Amendment 5 settled the first
before any edit ran, and amendment 6 the second with results in view. Read the
looser way, each condition holds, and with both read that way the page would have
been kept. In one way amendment 6 is looser than the first text: it accepts a
named test file where A4 said a named case, and both **after** answers on B rely
on that. The stricter readings stand, and the next protocol settles both before
its first run.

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

At most ten gaps are counted for an answer, so T could not show a difference. A
longer list is shuffled with Python's `random.Random(run).shuffle(list)`, where
`run` is a name such as `before-T1`, and its first ten are taken.
Two gaps before and three after were out of scope, all true.

Each edit, corrected ones included, fails a [small test of its own](https://github.com/Variance-Authority/variance-authority/blob/355ca6b2d6387e6b84bac6d8bc5692a91ac72115/docs/context/test-plan-trial/probes.txt)
that passes on the unedited source, so none of them changes nothing.

The same count under each reading the amendments left open:

| Reading | Before | After |
|---|---|---|
| As settled | 64 / 2 | 74 / 1 |
| Every listed gap, not ten | 72 / 3 | 96 / 1 |
| First edits, none corrected | 61 / 5 | 72 / 3 |
| The lists as first written | 63 / 1 | 71 / 1, one never run as first written |
| The rejection handled in `initial-promise` | 65 / 1 | 75 / 0 |

**After** has more true gaps in each. It has no more false ones in each. Only
the last reading changes condition 2.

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
shape. By file, both **after**
answers on T and on B are yes throughout, and all four on S and M fail A4. They say that other
tests hold a behaviour, and name no case or file.

## What limits this

- Few runs, one model, and three projects.
- The author of the page wrote the gap lists and the edits, and knew the arms.
  The scorer did not, and corrected the lists.
- Three edits were corrected after their first result was seen.
- **After** answers list more gaps: 102 against 77. More true gaps may come from
  longer lists.
- The record held only part of TanStack Query. Three **after** answers name gaps
  that `react-query`'s tests hold. The result counts them as true, because the
  record cannot show those tests: 10 of the 64 before, and 2 of the 74 after.

## What it cost

An **after** run took 115 to 683 seconds and 0.46 to 1.22 US dollars, a **before**
run 120 to 369 seconds and 0.74 to 1.15. The machine was shared and its load
varied, so the times are not a comparison.

## What is kept

The text that was tried is commit `ac78c7af4`, reverted in `b73359460`: the page,
a section and a changed description in `SKILL.md`, and a section moved out of
`writing.md`. Every
**after** run opened the page.

The [answers](https://github.com/Variance-Authority/variance-authority/tree/355ca6b2d6387e6b84bac6d8bc5692a91ac72115/docs/context/test-plan-trial/answers), the [gaps and edits](https://github.com/Variance-Authority/variance-authority/blob/355ca6b2d6387e6b84bac6d8bc5692a91ac72115/docs/context/test-plan-trial/breaks.txt) as written before any
edit ran, the [corrections and every result](https://github.com/Variance-Authority/variance-authority/blob/355ca6b2d6387e6b84bac6d8bc5692a91ac72115/docs/context/test-plan-trial/results.txt), and the scorer's
[verdicts](https://github.com/Variance-Authority/variance-authority/blob/355ca6b2d6387e6b84bac6d8bc5692a91ac72115/docs/context/test-plan-trial/verdicts.txt).

## The full records

The answers, the judges' lists, the probes, the edits and the skill diff the
answers read are kept at a pinned commit, outside `main`:
[`355ca6b2d638`](https://github.com/Variance-Authority/variance-authority/tree/355ca6b2d6387e6b84bac6d8bc5692a91ac72115/docs/context/test-plan-trial).
Paths in backticks above are relative to that folder.
