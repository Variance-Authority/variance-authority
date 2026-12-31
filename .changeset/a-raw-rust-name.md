---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
"@variance-authority/help": patch
---

`variance select` keeps a Rust test that names a changed module or crate by a word of the language, as `tiny::r#gen::a(1)` does. `r#` was read as part of the name, so `mod r#gen;` found no `src/gen.rs`, and the tests that reach that file were left out. `r#gen` and `gen` are now one name in a `mod`, a `use`, an `extern crate`, a path and a macro's arguments, and `variance ask symbol`, `ask uses` and `ask search` take either spelling. A recording made by `variance cargo` names the function `r#gen` as `gen` too, the name `ask` prints, so `covering --function gen` finds it. The source index moves to format version 74, so the next command builds the index again.
