---
"@variance-authority/sense": minor
"@variance-authority/help": minor
"@variance-authority/cli": patch
---

A case its runner retried keeps what each attempt reached as a reading of its own, under Jest and Playwright, so `variance story --compare outcome` compares the attempt that threw with the one that passed. The case index still holds the union of the attempts, and a case run once keeps nothing more.

`variance ask retried-tests` lists under a case's attempts what told them apart, worded as `story --compare outcome` words it: the first region only the attempts that threw reached, only those that passed reached, or charged to a different test line, with the warning that one run on a side may differ by chance and the command that lists them all. Attempts that reached the same code say so and name `VARIANCE_AUTHORITY_STORY=1`. `RetriedCase` carries the comparison as `compared`, and `@variance-authority/sense/story` exports the comparison's wording: `regionText`, `movedText`, `movedHeading`, `MOVED`, `ONLY_PASSED`, `ONLY_THREW`, `unsteadyText`, `armWords`, `lines`, `SINGLE` and `NOTHING_SEPARATES`.

Work a case left running after an attempt settled is written before the next attempt and never takes that attempt's settling, so a retry that passed while the attempt before it still worked is kept as passed.

Under Vitest and Rstest, which say where a retry begins, an attempt the runner gave up on at its timeout is a stopped attempt of its own rather than part of its retry, and the abandoned body settling later settles nothing. Jest says no such edge, so there a timed-out attempt still joins its retry.
