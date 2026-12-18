---
"@variance-authority/sense": patch
---

`sessionsAgainst` looks up each function's region in an index built once per file, so a file of many functions is matched in time linear in its functions: 16,000 functions took 1.6 s and now take 32 ms.
