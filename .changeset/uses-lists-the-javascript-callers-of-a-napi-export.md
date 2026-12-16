---
"@variance-authority/sense": patch
"@variance-authority/cli": patch
---

`ask uses --name` on a Rust function that `#[napi]` exports now lists the lines of the same package that read its JavaScript name off a value, destructure it where its type is written, or pass it as a string, where an interface or a type there declares the name. The lines have their own heading, which says they are matched by name. Where there are none, the answer says that no JavaScript caller was found.
