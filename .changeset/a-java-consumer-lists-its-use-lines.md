---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance ask uses --name <Type> --consumer <file>` lists the lines of a Java consumer that use the imported type: a field, a parameter, a local, a `catch`, a `for` or a resource variable written as the type, a cast to it, a `new` of it, a static use through its name, the `extends` or `implements` line, and each call or field read through such a value. Before, every Java consumer answered `Import on line <n> has no indexed local use.` A member answer such as `ask uses --name Ledger.post` lists the Java lines that call the member through a value written as its type, and each non-static method of a class that `extends` or `implements` the type as an `implement`; `ask symbol` on a Java member no longer says its use lines are read from JavaScript and TypeScript only. A value declared `var`, a generic's type argument, a dotted type name and a nested type are not read. A JavaScript or TypeScript `--consumer` answer now also lists the lines that use a member of the binding through a value written as its type. The source index format moves to 65, so the first run after the upgrade reads the workspace again.
