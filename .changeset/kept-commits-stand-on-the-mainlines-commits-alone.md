---
"@variance-authority/cli": patch
---

`carry keep` writes the commits no remote holds without storing a file as a change of the mainline's copy, so `carry take` reads them in a partial clone that checked out another tree, as CI's shards do.
