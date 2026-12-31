---
"@variance-authority/cli": patch
"@variance-authority/help": patch
"@variance-authority/sense": patch
---

`variance ask` finds a `pub` or `pub(crate)` Rust item inside `pub mod … { }`, by its own name or by its module path, and says it is exported. `ask symbol` and `ask uses` said that no file declared it, and `ask search` left it out.

The list `ask search` headed "without being exported" now holds such an item too, and is headed "outside the file's exports".
