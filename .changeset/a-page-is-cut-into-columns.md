---
'@variance-authority/png': patch
'@variance-authority/observe': patch
---

A page whose parts moved by different amounts, such as a sidebar that stayed beside content a banner pushed down, is compared part by part. Each part is matched to where it stood before, so the picture and the changed-pixel count show what changed and not the columns that only moved. A banner across every part is still reported as one inserted run.
