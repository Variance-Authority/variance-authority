---
"@variance-authority/cli": patch
---

`variance comment` heads a run that had no baseline for any subject "nothing was
compared" instead of "nothing to review". On a pull request,
`Variance-Authority/action` now fails when the base branch kept its baselines in
the Actions cache and the cache no longer has them, and says how to record them
again. It passed before, as if every subject were new. The pull request that adds
variance to a project still passes.
