---
"@variance-authority/sense": patch
---

`variance index` hashes each segment it publishes while it writes it, in place of before, and a store rewritten as one segment is hashed once instead of twice. The segments and their names are the same as before.
