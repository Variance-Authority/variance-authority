---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`variance coverage` counts what a test ran over uncommitted edits, as `variance covering` already does. Before, a region that only such a run entered was counted as never run, and a suite that had run only before a commit was refused as not recorded. `variance review --coverage` counts such runs too.
