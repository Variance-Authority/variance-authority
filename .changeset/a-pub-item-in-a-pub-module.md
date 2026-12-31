---
"@variance-authority/cli": patch
"@variance-authority/help": patch
"@variance-authority/sense": patch
---

`variance ask` finds a `pub` or `pub(crate)` Rust item inside `pub mod … { }`, by its own name or by its module path, and says it is exported. `ask symbol` and `ask uses` said that no file declared it, and `ask search` left it out.

`ask search` marks such an item `exported` in the list of names that a file declares and does not export.
