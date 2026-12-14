---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance proves` tries fine breaks under Jest: one condition, operator, value, call or property changed at a time. It repeats each test once per break in runs the file's tests share, as it does under Vitest, so a row can read `proven`, and most breaks no longer take a run of their own. This needs jest-circus, Jest's default runner. A test declared `concurrent` or `failing`, or one the project retries, is not repeated: its breaks get a run of their own, up to the limit on those, and a break that the shared runs judged for another test reads `not judged` for this one. A recording made under Jest now also keeps the name of the error a failed test stopped on, and Jest's other reporters find that name on the first of a test's `failureDetails`. Verdicts kept by an earlier version are asked again.
