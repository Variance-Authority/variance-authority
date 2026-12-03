---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A worktree's first `variance index` that starts from another checkout's index proves that checkout's records against the parse store that checkout fills, wherever its cache is, read and never written. A worktree started from another linked worktree that keeps its cache inside itself, as every checkout with no cache setting does, read and parsed every file again, since only its own store and the primary checkout's were consulted; it now reads only the files whose blobs differ.
