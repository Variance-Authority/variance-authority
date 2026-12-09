---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`variance proves` now keeps the verdicts of a fine break when one of its tests cannot be judged in the shared Vitest runs. That happens when the test failed after its last attempt closed, or when its closing attempt went otherwise than its first. Every test the runs judged keeps its verdict, and only that one test gives the break none. Before, such a test turned every fine break it entered into `not broken: the runs that repeat each case could not judge it`.
