---
"@variance-authority/sense": minor
"@variance-authority/help": minor
"@variance-authority/cli": minor
---

The index reads a Java type nested in another — a static nested class, an inner class, an enum, a record or an interface inside a type — as a member of the type that holds it, and its own methods, constructors, fields and constants as members of it, named as Java writes it: `Limits.PagedReadLimits.MAX_PAGE`. `ask symbol` and `ask search` find them by name and by their docs, and `ask orient --files <file>:<line>` packs the method of a nested class holding the line rather than the class around it. The members of a local or an anonymous class are still not read, and the answers that could miss one now name those instead of Java nested types. An index written before this release is read again, as the stored records and the source index format both move.
