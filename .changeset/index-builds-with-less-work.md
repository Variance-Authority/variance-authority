---
"@variance-authority/sense": patch
---

`variance index` does less work on a large checkout, and the index it writes holds the same bytes: a cold build decodes each committed blob once, keeps one copy of a line's text however many declarations share it, and hashes each segment as it writes it; the code map splits each part from its parent's connections alone; and the walk's parse runs, the map's notes and the package layouts are read across the cores.
