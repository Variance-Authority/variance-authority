---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

In a repository that opted in with `share.sourceIndex`, `variance index` on a checkout with no index starts from the one CI published and reads only the files the checkout changed, as it already did over an index another release wrote. Over an index of this release, it asks the share nothing while the checkout's merge base with the mainline is the commit its index was layered over; once the merge base moves and the share holds a newer index, it downloads only the segments the checkout's index does not hold, layers the checkout's part over it, and reads again only what the checkout changed. `SourceFetch` takes a fourth argument naming the index the update writes and whether it stands, and `placeSourceIndex` takes the index whose segments it links rather than downloads.
