---
"@variance-authority/cli": patch
"@variance-authority/raster": patch
"@variance-authority/store": patch
---

A run says in its report whether its baseline store held nothing, as
`emptyStore`, and `variance comment` heads a run where every subject is `new`
"nothing was compared" instead of "nothing to review". On a pull request into
the default branch, `Variance-Authority/action` now fails when that branch kept
its baselines in the Actions cache and the cache no longer has them, and says how
to record them again. It passed before, as if every subject were new. The pull
request that adds variance to a project still passes. With an older CLI the
action warns instead of failing.
