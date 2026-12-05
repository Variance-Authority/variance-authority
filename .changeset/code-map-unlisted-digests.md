---
"@variance-authority/sense": patch
---

`variance index` keeps less of what the code map's fold read. When git lists nothing at a spelling the entries tried, the fold now keeps an eight-byte digest of that spelling instead of a row for it. A later index checks whether git now lists a file or a directory at any of those digests, and updates the map when it does. Two spellings that share a digest cost an update, never a missed one. On a checkout of 555k files, the map stage's live memory fell from 17.4 GB to 5.8 GB. Its basis file fell from 2.9 GB to 0.7 GB, and an index with nothing changed now keeps the map in 2.5 s instead of 10.7 s. A basis written before this change is still read and asked whole, until the next fold writes the new shape.
