---
"@variance-authority/sense": patch
---

`sessionsAgainst` looks up each function's region in an index built once per file, so matching a file's functions takes time linear in them: at 16,000 functions in one file, the whole call fell from 1.7 s to 0.23 s, most of what is left being the cut of the file's text.
