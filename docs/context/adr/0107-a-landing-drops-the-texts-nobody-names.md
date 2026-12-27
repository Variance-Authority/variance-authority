# ADR-0107 — a landing drops the texts nobody names

**Status:** accepted
**Date:** 2026-12-28
**Supersedes in part:** [ADR-0085](0085-a-test-run-prunes-only-what-it-started.md),
its rule that a test run removes nothing but its own scratch, for `.texts/` only
**Relates to:** issue
[#3181](https://github.com/Variance-Authority/variance-authority/issues/3181),
[`kept_texts.rs`](../../../packages/sense/native/src/kept_texts.rs)

## Context

A run over uncommitted edits keeps the text it ran over in the layer's
`.texts/`. The next run over the same file replaces the rows that named that
text, and nothing removed it. ADR-0085 leaves whatever a run does not own to
`variance prune`, and accepts that a machine which only runs test suites is
never pruned. That machine is where these texts are written, one for each
version of each edited file, and each is a copy of somebody's source.

## Decision

After a landing has written its records, it empties every text in its layer's
store that no record names, and removes a name emptied more than a day ago.

ADR-0085 had two reasons, and neither holds here:

- **Whose run removed it was visible.** Dead runs and gone worktrees were judged
  by a daily stamp, so a run saw them or not by the hour. A text is dropped
  because no record names it, whichever run asks. The day a name stays is not
  visible either: no counted record can ask for it.
- **The prune's reads were credited to a test file.** This one reads in the
  native addon, which the recorder does not observe.

Everything else ADR-0085 leaves to `variance prune` stays there.

## Alternatives

- **Drop them in `variance prune`.** A repository that only runs its tests would
  keep every text forever, which is the defect.
- **Compress and never drop.** The store grows more slowly and still without end.

## Consequences

Each landing reads the records of its layer, its suites, its worktrees and those
outside the cache that keep texts there. One that cannot be read stops the drop
until it is rewritten or pruned.
