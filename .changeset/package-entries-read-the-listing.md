---
"@variance-authority/sense": patch
---

In a Git checkout, `variance index` now publishes each package's entries from the files Git lists, as its imports already resolve. Where a package's `tsconfig.json` extends a base config Git does not list, `ask package` and the search lines no longer take that base's `customConditions`. An entry they open is then the file its imports reach, and it no longer moves when somebody edits or deletes a file Git does not track. The same holds for an `exports` target, or the source behind one, that is on the disk and not listed.
