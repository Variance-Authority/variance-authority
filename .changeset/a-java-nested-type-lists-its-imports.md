---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance ask uses` over a Java type declared in another, `Limits.Paged`, now lists the files that import it by its own name, `import p.Limits.Paged;`, with the lines there that use it, under a heading that names the declaration they reach, and each line that writes it through its outer type, `Limits.Paged field` or `new Limits.Paged()`, as a read. Before, only a member read through the outer type's name was listed, and the import that names the nested type was not. A longer name, `p.Limits.Paged`, is not read for it, since its first part may be a package.
