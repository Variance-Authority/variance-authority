---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

An updated source index gives the same answers about Rust as a new one when an edit adds or removes a function, a `mod` line or a `pub use` line, and when a crate gets its first root file or a new name, or a `#[path]` target in a new folder is added. Before, a test that names the function by its whole path, as `tiny::add::extra()`, and was indexed before the function existed kept its old answer: `variance select` left the test out, and `ask uses` did not list it. The files whose paths pass through the edited one are resolved again, without being parsed again, and an edit inside a function body resolves nothing else. The source index moves to format version 77, so the next command builds the index again.
