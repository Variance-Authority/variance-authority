---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance index` after a small edit no longer walks the whole Watchman watch to prepare the grep index. It asked Watchman which of the moved files are regular with a name expression alone, which Watchman evaluates against every file it watches; it now names those paths, so Watchman looks up only them. On this repository the questions stage after a one-line edit goes from about 0.3 s to about 0.1 s, and the answers are those of a cold index.
