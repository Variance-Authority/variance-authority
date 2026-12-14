---
"@variance-authority/sense": minor
"@variance-authority/cli": patch
---

`variance grow` with many `--function` names joins the suites' records once for all of them, not once for each, and reads each story's steps once. On TanStack Query's query-core, 413 functions take 1.4 to 2.9 s. In `@variance-authority/sense/test-selection`, `valuesRead` and `growCallers` take `areaOf`'s answer.
