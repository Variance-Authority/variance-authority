---
'@variance-authority/cli': minor
'@variance-authority/report': minor
'@variance-authority/mcp': patch
'@variance-authority/playwright-test': patch
'@variance-authority/vitest-browser': patch
---

`variance accept --all` accepts the new subjects, and refuses a run that also has
changed ones, with both counts. Add `--include-changed` to accept the changed and
ignored subjects too, which replaces their baselines. Accepting says how many
were new and how many replaced a baseline. The GitHub Action's tick, `accept` and
`commit-baselines` still accept both; update the action together with the CLI,
because an older action passes only `--all`.
