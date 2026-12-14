---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance ask uses` lists a Java type nested two deep or more on each line that writes it through a type it is nested in: `Outer.Middle.Inner` through `import p.Outer;` or the file's own package, and `Middle.Inner` through `import p.Outer.Middle;`, as a type, with `new` and as the receiver of a member.
