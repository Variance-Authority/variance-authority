---
"@variance-authority/sense": patch
---

`variance index` no longer grows to tens of gigabytes on a JVM repository with thousands of source roots. Before, when a name a Java or Kotlin file uses matched no file, the index kept every path it had looked in, across every source root. Now it looks, and keeps a path, only in the roots whose directory for the name's package already holds a JVM file. If no root holds that package yet, it keeps one path in the importer's own root. So a lookup costs as many places as there are copies of the package, however many roots the repository has. A file added later in one of those directories still updates the edge.
