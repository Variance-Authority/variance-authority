---
"@variance-authority/sense": minor
---

The record keeps how many `expect` assertions each attempt of a test ran, under Jest, Vitest and Rstest, so a test that passed while asserting nothing reads `assertions: 0`. Vitest and Rstest count every attempt, retries included, failed soft assertions too. Vitest counts only when the case runner Variance Authority installs runs the test, so a project that sets its own `test.runner` leaves the count absent. Jest counts the assertions that passed, and only for the last attempt when it passed. A concurrent test that asserts through the shared `expect` rather than its context's own has no count, because that count includes its neighbours'. An absent count means nobody counted, never zero, and a record an earlier version wrote reads as before.
