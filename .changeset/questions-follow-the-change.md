---
"@variance-authority/cli": patch
"@variance-authority/help": patch
"@variance-authority/sense": patch
---

After an edit, `variance index` updates the questions `variance ask` answers from by reading only the files that changed since the source index was last written whole, and the packages that reach them or that they use. It read the whole repository before. On a generated monorepo of 4,000 packages, that step takes about 0.11 s after a one-file edit, where it took about 0.7 s. When it still reads everything, the `questions:` line says why. The first run after upgrading publishes the questions whole.
