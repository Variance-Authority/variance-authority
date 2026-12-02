---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance ask uses` and `docs_uses` list the lines a Rust file names what a `use` imports on, at any depth: in a function body, a closure, a macro argument, a type and a pattern whose name starts upper case, as a `const` in a `match` arm does, and in an inline module that imports it with its own `use` or with `use super::*`. A `--consumer` answer quotes those lines rather than saying `Import on line <n> has no indexed local use.`, and a line where a parameter or a local of the same name is another name is not listed. A name two `use`s in different scopes bind to different paths lists no line for either. Each path is read from the file first, so `super::x::T` and `super::super::x::T` from one and two modules down are one path; a path from `crate` and one from `super` are not compared, and a re-export is not followed. An attribute, `#[napi]` or a `derive` list, is not read. The source-index format version moves, so an index or stored parse an earlier release wrote is rebuilt.
