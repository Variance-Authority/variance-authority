---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A worktree's first `variance index` that starts from another checkout's index proves that checkout's records against the parse store that checkout fills, where this run would find it, and takes from that store, read and never written, the parses of the files it resolves again. A worktree started from another linked worktree that keeps its cache inside itself, as every checkout with no cache setting does, read and parsed every file again, since only its own store and the primary checkout's were consulted; it now parses only the files whose blobs that store does not hold. The worktree records that store beside its own, so its later updates and `variance ask grep` read it after their own, never writing it, and `ask grep` still skips the files its signatures rule out; `parseStoresFor` lists it third, followed by the stores that one started from, so a worktree started from one that was itself started this way reuses the parses too. The native update's `others` option is now a list of `{ index, store? }`, one entry per other checkout, rather than a list of index paths.
