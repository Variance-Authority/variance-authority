---
"@variance-authority/cli": minor
"@variance-authority/help": patch
"@variance-authority/mcp": patch
---

Start local change tracking when an agent host opens `variance serve --workspace`, so sandboxed test commands can use the checkout's existing daemon answers. Workspace MCP initialization and tool listing work before a source index has been published. A failed workspace read answers that tool call with an error and keeps the connection usable.
