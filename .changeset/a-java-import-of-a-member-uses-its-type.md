---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`ask uses --name B` now lists a Java or Kotlin file that imports a member of `B`: a static import, `import static a.B.m;`, or a nested type, `import a.B.Inner;`. Before, such an import counted only for the member it names, so `B` showed fewer consumers than it has. A nested type's lines are the lines its name is used on; when none is recorded, as for a static member, `--consumer` says the index holds no use lines for it rather than calling the import unused.
