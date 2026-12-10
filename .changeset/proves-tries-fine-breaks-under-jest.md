---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance proves` tries fine breaks under Jest: one condition, operator, value, call or property changed at a time. It repeats each test once per break in runs the file's tests share, as it does under Vitest, so a row can read `proven`, and most breaks no longer take a run of their own. This needs jest-circus, Jest's default runner. A test declared `concurrent` or `failing`, or one the project retries, still gets a run of its own per break. A recording made under Jest now also keeps the name of the error a failed test stopped on. Verdicts kept by an earlier version are asked again.
