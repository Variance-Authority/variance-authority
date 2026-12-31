---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
"@variance-authority/help": patch
---

`variance select` keeps a Rust test that names a crate only in the body of its own `macro_rules!`, or only by a path with a leading `::`, as `::tiny::add::a(1)` does. Neither was read, so an edit to that module left the test out. A leading `::` now starts at the crate even where the file has a module of the same name. A path a macro builds from its variables or from `$crate` is still not read. The source index moves to format version 75, so the next command builds the index again.
