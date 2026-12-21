---
'@variance-authority/sense': patch
'@variance-authority/cli': patch
---

`variance story --amplifiers` uses recorded returns to keep recursive calls with the function that made them. It compares runs with repeated calls when they are available and leaves per-run figures absent when overlapping calls prevent measurement. Stories with recorded returns are larger and use a new format version. The reader still accepts earlier stories.
