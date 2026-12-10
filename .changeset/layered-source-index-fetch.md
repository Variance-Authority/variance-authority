---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

In a repository that opted in with `share.sourceIndex`, `variance index` on a checkout with no index starts from the one CI published and reads only the files the checkout changed, as it already did over an index another release wrote. Over an index it started from a fetched one, `variance index` asks the share once for each merge base the checkout has with the mainline; when the share holds an index at or behind the new base, at a commit other than the one the index stands on, it downloads only the segments the checkout's index does not hold, layers the checkout's part over it, and reads again only what the checkout changed. Commands that only read the index never ask. `updateSourceIndex` takes `layer` to ask for this, `SourceFetch` takes the held index's path as a fourth argument and returns the base it layered over, `sourceIndexLayered(path)` reads that base, and `placeSourceIndex` takes the index whose segments it links rather than downloads.
