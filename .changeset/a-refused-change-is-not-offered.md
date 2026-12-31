---
'@variance-authority/report': patch
'@variance-authority/cli': patch
'@variance-authority/mcp': patch
---

When `variance accept` would refuse a change, because it did not reproduce when rendered by itself, its two readings disagreed, or the run kept no image or record of it, nothing offers to accept it. The HTML report, the pull request comment, `variance ask changes`, the MCP tool `variance_changes` and `variance adjudicate` print `variance accept --shape` only for a shape that settles a subject `accept` would take, and count only those subjects as settled. The report's list of commands for a subject leaves out `variance accept` where it would refuse. A `Change` from `clusterChanges` lists such subjects in `refused`, and `NOT_WHOLE.refused` holds the words for the reason.
