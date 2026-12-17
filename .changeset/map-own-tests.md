---
'@variance-authority/cli': minor
'@variance-authority/sense': patch
---

The Map of `variance view` colours each package by what its own tests entered, over every recorded suite, and marks each import that leads from a package to one its own tests cover less. The page lists those imports, the widest gap first, and a package names the less-tested packages it imports and the better-tested ones that import it. `variance coverage --packages` counts faster: it looks up the package of each test once.
