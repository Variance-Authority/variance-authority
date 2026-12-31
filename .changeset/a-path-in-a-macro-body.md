---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
"@variance-authority/help": patch
---

`variance select` keeps a Rust test that names a crate only in the body of its own `macro_rules!`, or only by a path with a leading `::`, as `::tiny::add::a(1)` does. An edit to that module left the test out. A leading `::` now starts at the crate even where the file has a module of the same name. Still not read in a macro: a path built from its variables or from `$crate`, and a `use` of a list, as `use tiny::{add::a};`. The source index moves to format version 75, so the next command builds the index again.
