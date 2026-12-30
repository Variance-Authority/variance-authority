---
"@variance-authority/report": patch
"@variance-authority/cli": patch
"@variance-authority/mcp": patch
"@variance-authority/tribunal": patch
---

A changed region that no component owns is no longer labelled `collateral`. On a page with no components, every change had that label, as if an edit elsewhere had caused it. The report page, `ask describe`, `ask changes`, the changelog and the review app now show such a change with its place, size and shape, and no label.
