---
"@variance-authority/sense": patch
---

`variance ask search` reads the dependency lexicon faster: it counts each package and owner it reads once, rather than once for every entry they offer, and keys its lookups by a faster hash. Its answers are unchanged.
