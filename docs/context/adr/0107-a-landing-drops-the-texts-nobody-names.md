# ADR-0107 — a landing drops the texts nobody names

**Status:** accepted
**Date:** 2026-12-28
**Supersedes in part:** [ADR-0085](0085-a-test-run-prunes-only-what-it-started.md),
its rule that a test run removes nothing but its own scratch, for `.texts/` only
**Relates to:** issue
[#3181](https://github.com/Variance-Authority/variance-authority/issues/3181),
[`kept-texts-named.ts`](../../../packages/sense/src/test-selection/kept-texts-named.ts)

## Context

A run over uncommitted edits keeps the text it ran over in the layer's
`.texts/`. The next run over the same file replaces the rows that named that
text, and nothing removed it. ADR-0085 leaves whatever a run does not own to
`variance prune`, and accepts that a machine which only runs test suites is
never pruned. That machine is where these texts are written, one for each
version of each edited file, and each is a copy of somebody's source.

## Decision

After a landing has written its records, it empties every text in its layer's
store that no record names. The empty file stays: selection finds an undone edit
by a digest the store lists, and one listed with no text charges its file whole.

ADR-0085 had two reasons, and neither holds here:

- **Whose run removed it was visible.** Dead runs and gone worktrees were judged
  by a daily stamp, so a run saw them or not by the hour. A text is dropped
  because no record names it, whichever run asks.
- **Which test file was credited with the prune's reads changed with
  scheduling.** Every landing makes these reads, so none depends on which run
  finished first.

Everything else ADR-0085 leaves to `variance prune` stays there.

A landing asks git what differs from `HEAD` in order to keep those texts, so the
drop belongs to the same pass. No other command changes which texts are named.

## Alternatives

- **Drop them in `variance prune`.** A repository that only runs its tests would
  keep every text forever, which is the defect. That command is for what no run
  can clear, and this store has no need of it.
- **Drop them in `variance select`, which reads the diff too.** A change in git
  renames nothing in a record, so a selection would find only what the last
  landing left, which is nothing, and pay for the look each time.
- **Remove the empty file later.** It holds no text, and a record that was not
  counted could no longer find its undone edit.
- **Compress and never drop.** The store grows more slowly and still without end.

## Consequences

Each landing reads the records of its layer, its suites, the worktrees whose
layers are in the same cache, and those outside the cache that keep texts there.
One that cannot be read stops the drop, and each run warns with its path, until
a run rewrites it or its directory is removed.

A worktree keeps its layer in its own cache by default, where the primary
checkout's landing does not look. So the first record a worktree copies from the
primary brings the texts it names with it. Without them a lockfile the primary has
since dropped could not be compared, and the tests of a changed package were
skipped.

The bytes are bounded by what the records name. The count of files is not: the
store keeps one empty file for each version a run saw.
