# Proposal comment

«handler»

## Responsibility

Renders the **docket** as one comment per project on a change proposal, found
by a marker in its own body that names the project, and rewritten in place.
Unless the operator turns it off, it also renders a comment for each edited file the
changes lead back to, which repeats part of the docket, and says how many of them
a proposal may hold.

## Bounded context

[Report](../../DOMAIN.md#report)

## Inputs and outputs

In: the artifact, the limits each list stops at, and optionally where the full
report and the images were published.

Out: a markdown body leading with the changes the diff does not reach, then
**drift**, then causes, then what has no
cause, then coverage — or the empty string. For a run that did not happen, a body
that says so and links the job. Where the operator asks, it carries a
box, and a tick in it reaches [`promotion`](../../retention/promotion/README.md)
through the [forge](../../../externals/code-forge.md). The comments for the
edited files go out as data, each with its file and its lines in the pull
request's diff, under one marker, because only the poster knows which of them the
pull request already has.

## Depends on

- [`docket`](../docket/README.md) — the causes it lists, and the collateral and unowned regions it counts
- [`exit code`](../exit-code/README.md) — the single decision about whether a comment exists
- [`run report`](../run-report/README.md) — the drift rows, the coverage list and the warnings
- [`shard merge`](../shard-merge/README.md) — the one artifact a sharded suite comments about

## Used by

- [`review`](../../review/README.md) — the agenda, delivered where acting on it is cheap

## Boundary

It is read in a hurry by somebody who came to merge, so every line spent on
something they cannot act on is a line spent making them stop reading. It leads
with **cause**s and counts collateral: one token change reaching three hundred
**subject**s is one item with the number beside it, never three hundred lines —
and the count is what makes the omission legible, because absent collateral
without a number is indistinguishable from collateral that does not exist.
What precedes the causes is what no reviewer of this proposal could have reached
on their own. A token's drift is a sum across approvals and is invisible in the
comparison in front of them. A change the diff does not reach looks like any
other change, and the walk in the artifact's `reach` is what tells them apart:
it is raised as a concern that claims a missing import path and nothing more,
and a walk that refused says so instead.

A comment on an edited file says that the edit reaches a changed component, and
never that it caused the change, because another edit can reach it too. The
verdict, the box and the whole list stay in the one comment of the conversation.

The docket exists exactly when the check is red over a report, and one function
decides both. Two bodies stand in its place, each read from the config alone: a
clean run replaces an earlier docket with *nothing to review*, naming who
accepted when the poster was told, and a run that did
not happen says that and links the job, because it left no report to render. A
second rule here would drift from that one on the cases that matter most, and either
direction is fatal in the same way — a red check with no comment sends a
reviewer to the log, and a comment beside a green check teaches them the comment
is advisory. A green run gets nothing at all, because a bot that comments on
every green proposal trains the team to filter it out and the filter does not
distinguish the red ones.

The marker lives in the body rather than in the author, because the same rule
has to work whether the credential posts as a bot or as a person, and a rule
keyed on either starts duplicating silently when the operator changes it. The
cost is stated: anyone who can comment can write the marker and have it adopted.
The marker names the config's `project`, because two configs gating one
proposal run two posters, and each has to find its own comment.

Nothing is capped silently. Every list has a limit, because a comment the host
refuses to render is a comment nobody reads, and every limit states what it hid
and how much of it there was — a truncated list that does not say so reads as
complete coverage.

Report in, string out. No network, no clock, no filesystem, and no runtime
import that has any, which is what lets every claim above be a test over a
hand-built artifact rather than a job on a real proposal. It posts nothing
itself.

## Implementation coordinates

- `packages/cli/src/commands/comment.ts` — `renderComment`, `DEFAULT_LIMITS`
- `packages/cli/src/commands/comment-marker.ts` — `commentMarker`, and the two
  bodies that need no report: `clearedComment`, `didNotRunComment`
- `packages/cli/src/commands/comment-lead.ts` — the part read without
  expanding: heading, the first few causes, and accept only when `promotionOf` would promote a subject
- `packages/cli/src/commands/comment-concern.ts` — the changed subjects `reach`
  leads to from no changed file
- `packages/cli/src/commands/comment-edits.ts` — the comments for the edited
  files and the lines they go on, posted by `.github/actions/variance/post-edits.mjs`
- `packages/cli/src/commands/diff-blocks.ts` — the changed blocks of a diff,
  which `review` reads too
- `packages/cli/src/commands/comment-unstable.ts` — the subjects that disagreed
  with themselves, from `unstableOf`
- `packages/cli/src/commands/comment-blocks.ts` — the blocks and the clamps
- `packages/cli/src/commands/comment-text.ts` — the two primitives the fold and
  the render both write through

## Diagram

```mermaid
flowchart LR
  DK[docket] --> PC[proposal comment]
  EX[exit code] --> PC
  RR[run report] --> PC
  SM[shard merge] --> PC
  PC --> REV[review]
```
