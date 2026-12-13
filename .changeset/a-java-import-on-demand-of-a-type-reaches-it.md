---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

A Java on-demand import of a type's members, `import static a.B.*;` or `import a.B.*;` where `B` is a class rather than a package, now reaches `B`'s file: `ask discover` follows it and `ask uses --name B` lists the importer. Before, such an import was read as a package that no source root holds, and reached nothing. A package import on demand, `import a.*;`, still reaches the package's files.
