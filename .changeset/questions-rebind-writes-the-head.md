---
"@variance-authority/sense": patch
"@variance-authority/help": patch
"@variance-authority/cli": patch
---

`variance index` keeps the questions over an index written again with the same content by writing only the small record of which index they answer for: the questions themselves, every export of the repository, are no longer written again. The questions store beside the index is now a manifest naming two files, the questions and that record, so a store published by an earlier version is published again once.

`openQuestionsStore` and `publishedHead` return promises: the store is opened by the index's own reader, which follows a manifest that writers keep moving as far as the index does, rather than giving up after three reads.
