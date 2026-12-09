---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance proves` calls a test hung under a break in a Vitest run many tests share once its attempt has run three times as long as its own attempt with nothing broken, and at least a quarter of a second, instead of five times and at least two seconds. A test of one second may take two under a break but not five, and a test of a few milliseconds whose break never settles costs a quarter of a second rather than two. A break run of its own keeps five times the whole unbroken run, and at least two seconds.

A verdict kept by an earlier ask now answers only an ask whose deadlines are the same, so the verdicts judged under the old deadlines are judged again.
