---
"@variance-authority/sense": patch
---

When `variance index` updates the code map in part, it resolves again only the entries of the packages whose entries could have moved: a package holding a file that came, went, or was marked or unmarked as output; a package that came, went or changed what it offers, and the nearest package above it; and a package whose entries read something off the disk or out of git's listing that answers otherwise now. Every other package keeps its entries. The map notes what each package's entries read, so a map written by an earlier build is folded once more, to note them.
