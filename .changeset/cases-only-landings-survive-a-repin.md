---
'@variance-authority/cli': patch
'@variance-authority/sense': patch
---

Cases a run landed without measuring coverage survive a newer mainline record

A shard or a local run that measured no coverage still lands its case results. The checkout's ledger now names those cases as its own, at the commit they ran at, apart from the row of their file. When a newer mainline record arrives, those cases stay over the new record's row of the file, by the same ancestry rule as measured rows. Before, the new record's cases replaced them. Moving onto a new record also asks Git about each pair of commits once.
