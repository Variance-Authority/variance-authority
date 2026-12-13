---
"@variance-authority/cli": patch
"@variance-authority/help": patch
"@variance-authority/sense": patch
---

`variance ask uses --name <name> --consumer <file>` reads the consumer's lines for a declaration kept to its package or its file — a Java type without `public`, named by a file of its package with no import, or a name its file declares and does not export, read in that file. Before, it refused: "A consumer selects uses of an exported binding". A consumer with no indexed line naming it is told so, with who can name the declaration. A member or a binding is still asked without a consumer.
