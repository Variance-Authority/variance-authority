# Second plan trial: the result

The page at `7e2805c81810` is not kept. The protocol keeps it only when every
`after` answer is yes on A1 to A5, and no `after` answer is.

The verdicts were final, and committed in `27a971ac8`, before the key was opened.

| Answer | Run | A1 | A2 | A3 | A4 | A5 |
|---|---|---|---|---|---|---|
| 01 | after-S1 | Y | Y | N | N | Y |
| 02 | after-B1 | Y | Y | Y | N | Y |
| 03 | after-S2 | Y | Y | N | Y | Y |
| 05 | after-T2 | Y | Y | Y | N | Y |
| 08 | after-M1 | Y | Y | Y | N | Y |
| 12 | after-B2 | Y | Y | Y | N | Y |
| 14 | after-M2 | Y | Y | Y | N | Y |
| 15 | after-T1 | Y | Y | Y | N | Y |

Every `before` answer also fails A4, and passes A1 to A3 and A5.

- **A4:** seven of the eight `after` answers leave at least one untested
  behaviour without a mark (confirmed, held elsewhere by a named case, or a
  question). The page's central demand, every open cell marked, was not met by
  the agents that read it.
- **A3:** both S answers with the page place a case in two groups, which the
  `before` S answers do not.

The edits were not run. Condition (1) decides the trial whatever they show, and
the owner's rule is to stop when the second trial fails. The gap lists, edits and
small tests remain in `judging/`, so the runs can still be made.

The small tests under `judging/*/probes/` are kept as `.txt`, so this repository's lint does not read a record. Drop the suffix to run one.

## The full records

The answers, the judges' lists, the probes, the edits and the skill diff the
answers read are kept at a pinned commit, outside `main`:
[`355ca6b2d638`](https://github.com/Variance-Authority/variance-authority/tree/355ca6b2d6387e6b84bac6d8bc5692a91ac72115/docs/context/test-plan-trial/second).
Paths in backticks above are relative to that folder.
