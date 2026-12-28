---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

Sandboxed runners can select from a complete patch supplied through
`VARIANCE_AUTHORITY_DIFF` in an agent-owned checkout. The runner verifies the
named files against the daemon's published index using the existing mailbox.
It runs the whole suite when the evidence is unavailable. Use the same
off-checkout cache for the daemon and the runner, and set
`VARIANCE_AUTHORITY_SINCE` to the patch and recording's commit.
