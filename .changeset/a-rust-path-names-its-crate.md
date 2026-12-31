---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance select` keeps a Rust test that calls a crate of the repository by its path, as `tiny::a::a(1)` or `assert_eq!(tiny::a::a(1), 2)`, with no `use` above it. Before, a selection made from imports left that test out when the crate changed, and `variance ask uses` did not list the call. The source index moves to format version 72, so the next command builds the index again.
