---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance grow` with many `--function` names answers in seconds where it took most of a minute: it joins the suites' records once for all of them, not once for each, and reads each story's steps once. On TanStack Query's query-core, 413 functions take 1.4 to 2.9 s instead of 41 to 44 s. The answer is the same. In `@variance-authority/sense/test-selection`, `valuesRead` and `growCallers` take `areaOf`'s answer in place of the readings.
