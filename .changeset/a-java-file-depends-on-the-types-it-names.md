---
"@variance-authority/sense": patch
---

A Java file now depends only on the files of its own package whose types its code names, not on every file in the package. A class no longer counts as importing each class beside it, so `ask uses`, `ask discover --to` and `select` stop reporting a whole package as the dependents of one file in it. A Kotlin file still depends on its whole package, since a top-level function it calls may live in any file there. Records stored by an earlier release are read again, so an unchanged file gets the new edges too.
