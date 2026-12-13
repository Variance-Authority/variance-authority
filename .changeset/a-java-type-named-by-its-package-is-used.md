---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A Java file that names a type by its package with no import, `new com.example.util.Counter()` or `com.example.util.Numbers.one()`, now imports it: `variance ask uses` and `ask discover` list the file, and `ask uses --consumer` lists the first line that names the type. A name a field, a parameter, a local or an imported type heads is read as before. A member reached through such a name, and the same spelling in a Kotlin file, are not read.
