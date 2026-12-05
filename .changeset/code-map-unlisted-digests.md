---
"@variance-authority/sense": patch
---

`variance index` keeps less of what the code map's fold read. When git lists nothing at a spelling the entries tried, the fold now keeps an eight-byte digest of that spelling instead of a row for it. When the paths git lists have moved since, a later index checks whether git now lists a file or a directory at any of those digests, and updates the map when it does. A listed path that shares a spelling's digest costs an update on each such index, never a missed one. On a checkout of 555k files, measured on an Apple M4 Pro laptop with 48 GB, the map stage's live memory fell from 17.4 GB to 5.8 GB. Its basis file fell from 2.9 GB to 0.7 GB, and an index with nothing changed now keeps the map in 1.5 s instead of 5.4 s. The first index after upgrading folds the map once, because a map written before this change records those spellings in another shape.
