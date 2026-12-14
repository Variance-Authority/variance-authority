---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

A Java file that imports a package on demand, `import p.*;`, is now listed by `variance ask uses --name <Type>` for each type of `p` its body names, where it was listed for none. A file is listed only for the types it names, and a name it declares or imports by name keeps that meaning. A name that both its own package and a package on demand hold as a file is listed for both, though Java takes its own package's. The source index format moves to 68, so the first run after the upgrade reads the workspace again.
