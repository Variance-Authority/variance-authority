---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance select` keeps a Rust test that takes a function sharing its name with a module, as `tiny::add(1)` or `use tiny::add`, whether the crate's root declares the function beside `pub mod add`, or re-exports it with `pub use add::add` or a `pub use` that ends in `*`. Before, a selection made from imports left the test out when the function changed, or when the file declaring or re-exporting it did. A path that only passes through a module, as `tiny::add::helper()`, is not taken for the function. The source index moves to format version 73, so the next command builds the index again.
