# Third plan trial: the result

The page at `2a4015e60` is kept. Under the frozen protocol, all three conditions
hold on files that no earlier trial used.

The verdicts, lists and counts were committed before the key was opened:

- the verdicts in `4201bd49d` (`judging/2-scorer`);
- the final lists in `4201bd49d` (`judging/5-final-lists`);
- the counts in `d1e177ea1` (`judging/6-results`).

## Condition 1: every `after` answer is yes on A1 to A5

| Answer | Run | A1 | A2 | A3 | A4 | A5 |
|---|---|---|---|---|---|---|
| 01 | after-B2 | Y | Y | Y | Y | Y |
| 04 | after-S2 | Y | Y | Y | Y | Y |
| 06 | after-M1 | Y | Y | Y | Y | Y |
| 08 | after-T1 | Y | Y | Y | Y | Y |
| 09 | after-B1 | Y | Y | Y | Y | Y |
| 12 | after-T2 | Y | Y | Y | Y | Y |
| 14 | after-S1 | Y | Y | Y | Y | Y |
| 15 | after-M2 | Y | Y | Y | Y | Y |

Every `before` answer fails A4, and both M `before` answers also fail A3.

In the second trial, seven of the eight `after` answers failed A4. That gap
closed with the ledger: one table of untested behaviours, each with its
evidence and its mark.

## Condition 2: no gap an `after` answer calls confirmed is false

The only confirmed gap that proved false is in answer 13, `before-S2`. There,
`||` changed to `&&` was said to survive, but `validate.test.ts > can ignore
unknown events and emitted events` catches it.

## Condition 3: true and false gaps in scope

| | `before` | `after` |
|---|--:|--:|
| In scope, among each answer's ten: true | 53 | 66 |
| In scope, among each answer's ten: false | 9 | 0 |
| In scope, every gap: true | 98 | 103 |
| In scope, every gap: false | 12 | 2 |

`after` has more true gaps and fewer false ones. No edit was corrected
(`judging/6-results/results.txt`, section 5).

| Answer | Run | Ten: true / false | Every gap: true / false |
|---|---|--:|--:|
| 01 | after-B2 | 6 / 0 | 13 / 0 |
| 02 | before-S1 | 9 / 0 | 17 / 0 |
| 03 | before-M1 | 8 / 1 | 9 / 2 |
| 04 | after-S2 | 10 / 0 | 13 / 0 |
| 05 | before-B1 | 4 / 0 | 8 / 0 |
| 06 | after-M1 | 8 / 0 | 8 / 0 |
| 07 | before-M2 | 7 / 3 | 15 / 4 |
| 08 | after-T1 | 10 / 0 | 15 / 0 |
| 09 | after-B1 | 5 / 0 | 8 / 0 |
| 10 | before-B2 | 4 / 0 | 10 / 0 |
| 11 | before-T2 | 8 / 1 | 11 / 2 |
| 12 | after-T2 | 9 / 0 | 17 / 1 |
| 13 | before-S2 | 7 / 2 | 15 / 2 |
| 14 | after-S1 | 9 / 0 | 20 / 1 |
| 15 | after-M2 | 9 / 0 | 9 / 0 |
| 16 | before-T1 | 6 / 2 | 13 / 2 |

## Reported, deciding nothing

- **Cost at list price:** `before` $4.74 and `after` $5.48 over eight runs each.
- **Mean time per run:** `before` 41 s and `after` 70 s.
- **Judges:** the lister, the scorer, the lister's replies, the referee, the
  lister applying the referee's decisions, and the lister running the edits.
  Together they cost $24.76.
- **Edits:** 147 edits ran. Each one failed its own small test and passed on the
  unedited source. A known break in each project was caught first.
- **One note on the runner:** in `useHover.test.tsx`, an assertion that throws
  inside a listener prints its error, yet Vitest exits 0. By the protocol, the
  edit's run passes.

## The full records

The answers, the judges' lists, the probes, the edits and the skill diff the
answers read are kept at a pinned commit, outside `main`:
[`355ca6b2d638`](https://github.com/Variance-Authority/variance-authority/tree/355ca6b2d6387e6b84bac6d8bc5692a91ac72115/docs/context/test-plan-trial/third).
Paths in backticks above are relative to that folder.
