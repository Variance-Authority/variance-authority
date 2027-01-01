---
'@variance-authority/sense': minor
'@variance-authority/cli': patch
---

With `share.sourceIndex` on, a directory or HTTP share is sent CI's source index
compressed: 85 MB instead of 293 MB for Kibana's 115,177 files. Each job or
checkout that fetches it downloads that much less. A git share is unchanged,
because git compresses what it stores.
`carriedSourceIndex` takes `'zstd'` to carry its pieces so. The first publish after
the upgrade sends the whole index again.

A checkout on an older release that reads the same index format cannot place a
compressed index, and keeps its own or reads every file until it is upgraded.
