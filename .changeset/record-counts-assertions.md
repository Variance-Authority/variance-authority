---
"@variance-authority/sense": minor
---

The record keeps how many assertions each attempt of a Jest or Vitest test ran, as the runner counted them, so a test that passed while checking nothing reads `assertions: 0`. Vitest counts each attempt, retries and repeats included, when the case runner Variance Authority installs runs it; a project that sets its own `test.runner` leaves the count absent. Jest counts the assertions that passed in the last attempt, read only when that attempt passed. Rstest's attempts carry no count. An absent count means nobody counted, never zero, and a record an earlier version wrote reads as before.
