---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance ask uses` and `docs_uses` list the lines a Rust file names what a `use` imports on, at any depth: in a function body, a closure, a macro argument, a type and a pattern whose name starts upper case, as a `const` in a `match` arm does, and in an inline module that imports it with its own `use` or with `use super::*`. A `--consumer` answer quotes those lines rather than saying `Import on line <n> has no indexed local use.`, and a line where a parameter or a local of the same name is another name is not listed. Lines are kept by name, so when an item and a `use`, or `use`s in two scopes, bind one name, each lists the lines of all of them rather than miss its own. Not read: a name formatted in a string, `"{name}"`, an attribute such as `#[napi]` or a `derive` list, a name a glob `use m::*` brings in, and an item reached by `use super::*` from a module two levels in; for those, `variance ask grep --query <name> --from <file>` lists the lines whose text names it. The source-index format version moves, so an index or stored parse an earlier release wrote is rebuilt.
