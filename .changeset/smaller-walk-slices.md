---
"@variance-authority/sense": patch
---

`variance index` reads a large checkout 2,048 files at a time rather than 16,384, so its walk holds fewer reads at once: about 0.25 GB fewer on a checkout of 555k files, for about 2 s more of walk. The command's peak memory comes later in the walk, so it is lower only where the walk holds less after the reads than the reads themselves. What it prints is unchanged.
