---
"@variance-authority/sense": patch
---

A cold `variance index` decodes each committed blob once, and reads the package layouts above each wave of files across the cores while the wave is read, so fewer resolves wait on another thread's read of a package's configs. The index holds the same bytes as before.
