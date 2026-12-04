---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A worktree's first `variance index` starts the code map, the dependency lexicon and the questions from the ones beside the index it started from, as it already did the index, rather than making each again from nothing. Each is then kept, or updated from what differs, and its line says which. A publication the worktree holds already is never replaced. The lexicon now stamps the project files the resolver read by their bytes rather than when they were written, and the code map and the questions spell where a path resolves inside the checkout relative to it, so another checkout of the same files reads the same stamps. A worktree index that read no file again carries the source identity of the one it started from, so the questions kept beside that one stay kept. The lexicon is made once more after upgrading, as its stamps change.
