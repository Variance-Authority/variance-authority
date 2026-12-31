---
'@variance-authority/isolator': patch
'@variance-authority/sense': patch
---

What a module puts in another module's `Map` through `getOrInsert` or `getOrInsertComputed` as it loads is in every session, as it is through `set`.
