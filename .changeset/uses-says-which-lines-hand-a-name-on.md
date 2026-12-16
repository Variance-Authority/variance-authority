---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`ask uses --name` on an exported JavaScript or TypeScript name that no source file imports, or that only tests and stories import, now says which lines of its own file hand it on as a value: as an argument, to a property, or in an array or an object. It also says that calls made through that value are not counted, so a function kept in a registry no longer reads as unused. A default export, and an export named differently from its declaration, now list the lines of their own file that use them.
