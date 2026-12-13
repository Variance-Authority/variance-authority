---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

`ask uses` lists a Java file that statically imports a member of a nested type, `import static p.Limits.Paged.MAX;`, as a use of `Limits.Paged` on its import line, as `import p.Limits.Paged;` already was.
