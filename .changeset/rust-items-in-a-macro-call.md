---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`variance ask symbol` and `docs_symbol` find a Rust item written in a macro call's arguments where an item may stand, as `self_cell!( … pub(crate) struct Opened … )` and `thread_local! { static … }` write one, on its own line and with the doc written above it inside the call. A `pub` one at the file's top level is exported, so `variance ask uses` lists the files that import it, and the file's own lines that use it past its declaration. Only arguments that parse cleanly as Rust items count, so a call such as `println!` or `paste!` declares nothing. The source-index format version moves, so an index or stored parse an earlier release wrote is rebuilt.
