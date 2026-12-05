---
"@variance-authority/sense": patch
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

The questions store no longer keeps who imports a published name, how often, or the order a package's entry point lists its names in: `ask symbol`, `ask uses`, `ask search` and `ask packages` count them off the import sites when they answer, and answer as before. Every row the store keeps now belongs to one file, and the store is about 3% smaller. A store written by an earlier version is written again once.
