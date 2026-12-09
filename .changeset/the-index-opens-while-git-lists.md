---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

An update no longer waits for git to list the checkout before it opens the source index, and `variance index` no longer waits before it opens the parse stores. They open while git lists, and the update takes them opened. With `VARIANCE_AUTHORITY_INDEX_STAGES=1`, that open writes its own `open beside listing` line.
