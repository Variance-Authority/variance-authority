---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A worktree's first `variance index` starts the code map, the dependency lexicon and the questions from the ones beside the index it started from, as it already did the index, rather than making each again from nothing. Each is then kept when nothing differs. Otherwise the code map and the lexicon are updated from what differs, and the questions are published again. Each line says which. A publication the worktree holds already is never replaced. A project file the lexicon's resolver read now holds while its bytes are the same, even if it was written later or in another checkout. The code map and the questions spell where a path resolves inside the checkout relative to the checkout, so another checkout of the same files holds them too. A worktree index that read no file again carries the source identity of the one it started from, so the questions kept beside that one stay kept. The lexicon is made once more after upgrading, as its stamps change.
