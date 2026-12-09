---
"@variance-authority/sense": patch
---

`variance index` keeps less of what the code map's fold read. When the entries ask what git lists at a path and git lists nothing there nor any file above it, or ask whether git vouches for a path it lists nothing at, the fold now keeps an eight-byte digest of the path instead of a row, and a digest of each path above it. When the paths git lists have moved since, a later index checks whether git now lists anything at one of those paths, or a file above one, and updates the map when it does. On a checkout of 555k files, measured on an Apple M4 Pro laptop, the basis file fell from 693 MB to 298 MB, an update after a four-hour move spent under half as long writing and reading it, and the map stage's peak memory fell from 5.4 GB to 4.3 GB. The first index after upgrading folds the map once, because a map written before this change records those paths in another shape.
