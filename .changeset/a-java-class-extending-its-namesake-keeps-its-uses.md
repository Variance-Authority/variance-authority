---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

A Java class that extends a type of its own name, written by its package (`class Config extends p.sub.Config`), keeps its own `ask uses` answer: a name written by its package no longer counts as an import of its last part, so the class is still its file's export.
