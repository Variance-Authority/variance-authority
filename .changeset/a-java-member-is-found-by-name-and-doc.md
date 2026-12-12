---
"@variance-authority/sense": minor
"@variance-authority/help": minor
"@variance-authority/cli": minor
---

The index reads the members of a Java top-level class, interface, enum, record or annotation — its methods, constructors, fields, enum constants, record components and annotation elements — with their container, declared line and `/** */` doc. `ask symbol` finds them by name, `ask search` by name and by the words of their docs, `ask orient --files` lists them under their type, and a line inside a method packs that method rather than the whole class. The lines that use a member are still read from JavaScript and TypeScript only, so `ask uses` and `ask symbol` name a Java member's declaration for its language server's find-references. A member of a type nested in another is not read yet, and every answer that could miss one names Java nested types among what was not read. `ask search --format json`'s `membersUnread` now spells what was not read as its sentence does, `Rust files` or `Java nested types`, rather than a language's name. An index written before this release is read again, as the stored records and the source index format both move.
