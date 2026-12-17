---
"@variance-authority/cli": minor
"@variance-authority/sense": minor
---

`variance layers --move <path>... --to <package>` says what moving files to another package would do before you edit anything: which package imports appear and go, which cycles of packages it closes or opens, and which layers and tiers move. A path is a file or a folder. `@variance-authority/sense` answers the same as `layersMoving()`.
