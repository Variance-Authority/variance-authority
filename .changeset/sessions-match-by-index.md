---
"@variance-authority/sense": patch
---

`sessionsAgainst` looks up each function's region in an index built once per file, so matching a file's functions takes time linear in them: at 16,000 functions in one file, matching took 1.6 s and now takes 32 ms, and the whole call fell from 1.9 s to 0.2 s.
