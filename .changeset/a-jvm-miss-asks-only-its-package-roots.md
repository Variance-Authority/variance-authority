---
"@variance-authority/sense": patch
---

`variance index` no longer runs out of memory on a JVM repository with thousands of source roots. When a name a Java or Kotlin file uses matched no file, the index kept every directory it had looked in, across every source root, for each name. Now it looks only in the roots whose directory for the name's package already holds a JVM file, and keeps only those. So a lookup costs as many places as there are copies of the package, however many roots the repository has. A file added later in one of those roots still updates the edge.
