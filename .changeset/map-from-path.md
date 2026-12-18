---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
"@variance-authority/mcp": patch
"@variance-authority/report": patch
---

Open the Map from a file or directory with `variance view --from <path>`. The Map follows indexed file imports at every distance, draws the cross-package imports those files make, and says how many reached files have incomplete import data. The Starting packages table lists the owners of the starting files, highest layer first.

The source index now resolves package imports inside workspaces that declare their own members.
