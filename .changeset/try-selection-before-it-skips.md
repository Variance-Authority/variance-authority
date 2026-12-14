---
"@variance-authority/cli": patch
---

The `variance-authority` skill's test-selection reference now says how to try `variance select` before it skips anything: ask it first in a job that still runs the whole suite, keep the JSON, and check each failed test file against `skip`.
