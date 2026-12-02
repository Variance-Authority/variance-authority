---
"@variance-authority/cli": patch
"@variance-authority/sense": patch
---

`variance covering --since` no longer says a test file ran over another text of a changed file when its run ran over that file's text at the diff's base, as a run recorded before the edit did. It says `<test file> ran over <file> as it is at the diff's base`, with when the run landed, and the JSON stand carries `text: "base"` with `base` naming those files. A run over a text that is neither the base's nor the one on disk is still said to have run over another text. Sense's `ranOver` now gives the name a run's text is known by even when nothing keeps that text.
