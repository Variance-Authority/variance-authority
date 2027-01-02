---
'@variance-authority/png': patch
'@variance-authority/observe': patch
---

A page whose parts moved by different amounts, such as a sidebar that stayed beside content a banner pushed down, is compared part by part. Each part is matched to where it stood before, so the picture and the changed-pixel count show what changed and not the columns that only moved. Rows that every part gained alike, such as a banner's, are still reported as one inserted run.

A page that did not change is answered as soon as its two images are decoded, before any row is matched.
