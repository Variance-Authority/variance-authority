---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance ask symbol` and `docs_symbol` find a Rust item written in a macro call's arguments where an item may stand, as `self_cell!( … pub(crate) struct Opened … )` and `thread_local! { static … }` write one, on its own line and with the doc written above it inside the call. A `pub` one at the file's top level is exported, so `variance ask uses` lists the files that import it and the other lines of its own file that use it, and a `mod` or `use` written there is read as one written in the call's place. Only arguments that parse cleanly as Rust, at least one of them an item, count: a call such as `println!` or `paste!` declares nothing, and neither does one with any piece that is not Rust, as `self_cell!`'s `impl {Debug}` is. The source-index format version moves, so an index or stored parse an earlier release wrote is rebuilt.
