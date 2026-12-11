---
"@variance-authority/sense": minor
"@variance-authority/help": minor
"@variance-authority/cli": minor
---

The index reads the members of a Java class, interface, enum or record — its methods, constructors, fields and enum constants — with their container, declared line and `/** */` doc. `ask symbol` and `ask search` find them by name and by the words of their docs, `ask orient --files` lists them under their type, and a line inside a method packs that method rather than the whole class. The lines that use a member are still read from JavaScript and TypeScript only, so `ask uses` and `ask symbol` name a Java member's declaration for its language server's find-references. A member of a type nested in another is not read yet. An index written before this release is read again, as the stored records and the source index format both move.
