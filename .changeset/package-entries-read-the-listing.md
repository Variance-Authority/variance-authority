---
"@variance-authority/sense": patch
---

In a Git checkout, `variance index` now publishes each package's entries from the files Git lists, as its imports already resolve. Where a package's `tsconfig.json` extends a base config Git does not list, `ask packages` and `ask search` no longer take that base's `customConditions`. An entry `ask packages` opens is the file an import of it reaches, and it no longer moves when somebody edits or deletes a file Git does not list. The same holds for an `exports` target, or the source behind one, that is on the disk and not listed.
