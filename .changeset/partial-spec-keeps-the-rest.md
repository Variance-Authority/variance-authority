---
"@variance-authority/playwright-test": patch
"@variance-authority/sense": patch
---

A Playwright run that reaches only part of a spec file, under `--grep`,
`--last-failed`, `.only`, a line number, `--project` or `--max-failures`, or
because a worker process died, now records that spec incomplete. The tests it
did not reach keep the regions and time an earlier run recorded, and the next
selection runs the spec whole. Such a run used to record the spec as whole, so a
later edit that only a left-out test entered was skipped.

A spec that hands `createVariance()` a run descriptor with `tests: true`, as an
Rstest suite does, is now recorded incomplete too and runs every time. Each of
its sessions used to retire what the one before it recorded.
