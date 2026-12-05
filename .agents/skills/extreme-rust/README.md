# extreme-rust

A performance engineering skill for agents working on this repository's Rust,
most of it the native crate in `packages/sense/native`. It lives here, is
maintained here, and does not ship: agents find it through `.agents/skills`
and the `.claude/skills` link. Its companion,
[`extreme-data-structures`](../extreme-data-structures/), chooses the
representation; this one makes the implementation fast and small.

It is an instruction bundle, not a compiler plugin. Correct it when a
measurement proves a line wrong.
