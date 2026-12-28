# It's Friday #7: Evidence has a date

A test result is always about a particular version of code. That becomes awkward when a pull request receives another push, or when its branch is behind main. This week, several changes made the age and identity of recorded evidence more visible in decisions about what to run next.

*Retrospective edition. Development through 2026-11-06; written later from the linked public record.*

## The second push is a new question

[PR #897](https://github.com/Variance-Authority/variance-authority/pull/897) describes using a pull request's previous run when selecting work for its next push, including work left red. The purpose is easy to understand: after a small follow-up edit, a developer wants feedback about what changed since the earlier run, without forgetting failures that still need attention.

But “previous” must refer to a compatible state, not just a conveniently recent timestamp. A result tied to a different source tree can be useful history without being evidence that the current tree has passed.

## Where the branch separated matters

[PR #934](https://github.com/Variance-Authority/variance-authority/pull/934) lets a [Git-backed share](../sharing.md) keep published mainline records by commit so a checkout behind main can find a record at its merge base, or the nearest suitable earlier record. Directory and HTTP shares keep only the latest record. The share falls back to the latest record when there is no suitable record at or before the merge base. The merge base is the shared history from which the branch and current main diverged. A record from later main may include changes the branch never had.

```text
shared commit ───── newer main
      └──────────── pull-request branch
      ↑
 record here describes the shared starting point
```

The PR describes widening selection when a usable record is older than that base. This is the cost of being honest about a gap: work between the record and the comparison point may need to be considered rather than treated as already observed.

## An old observation is still an observation

[PR #839](https://github.com/Variance-Authority/variance-authority/pull/839) separates code reached over its current text from code reached only over an older text, and names unknown cases where the source behind a reading is unavailable. That is a more useful distinction than erasing history or calling it current coverage.

Together the changes suggest a rule for interpreting any fast answer: ask not only which test ran, but **what source it ran against**. Incremental execution becomes powerful when old work can be reused; it becomes misleading if old work is silently assigned to new code.
