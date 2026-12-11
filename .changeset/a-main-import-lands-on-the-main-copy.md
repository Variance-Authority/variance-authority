---
"@variance-authority/sense": patch
---

A Java or Kotlin import of a name that two source roots both declare now lands where the build would compile it, not on whichever root is shortest. A file under `src/main` no longer lands on a test stub of the same class in another module while the real class exists, so `ask discover --to` and `ask uses` on the real class list its importers. A copy in the importer's own source root comes first, then one in its own module — the directory a `pom.xml` or `build.gradle` makes one — then a main copy before a test copy, and copies nothing tells apart are each an edge. Records stored by an earlier release are read again, so an unchanged file gets the new edges too.
