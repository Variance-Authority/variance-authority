---
"@variance-authority/sense": minor
"@variance-authority/help": minor
"@variance-authority/cli": minor
---

The index reads the members of a Java class, interface, enum, record or annotation — its methods, constructors, fields, enum constants, record components and annotation elements — with their container, declared line and `/** */` doc. `ask symbol` finds them by name, `ask search` by name and by the words of their docs, `ask orient --files` lists them under their type, and a line inside a method packs that method rather than the whole class. `ask search --format json`'s `membersUnread` spells what was not read as its sentence does, such as `Rust files` or `Java local and anonymous classes`, rather than a language's name. An index written before this release is read again, as the stored records and the source index format both change.
