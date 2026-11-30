---
'@variance-authority/sense': patch
---

Runtime imports skip declaration files

When an import resolves to a TypeScript declaration, the source scan and diff resolver look for the package's executable entry. A declaration-only target supplies no runtime file edge. Explicit type imports and requests written inside declaration files keep their type relationships.
