---
"@variance-authority/sense": patch
---

`variance index` checks the parses it keeps against the files' bytes on its file readers, rather than one file after another, so an update that reads many files again spends less time reading them. A kept parse whose file's bytes moved is still read again.
