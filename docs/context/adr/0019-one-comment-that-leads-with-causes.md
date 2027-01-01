# ADR-0019 — One comment per project, updated in place, leading with causes

**Status:** accepted
**Date:** 2026-08-03
**Amended by:** [ADR-0090](0090-a-moved-identity-is-a-cause-not-a-verdict.md) — a suite pinned to a moving image goes `changed` with the platform named as the cause, not `incomparable`; the pinned container is still what keeps that from happening on somebody else's schedule
**Extends:** ADR-0012 (observability and the damage boundary), ADR-0017 (the exit code is the interface)
**Discharges:** the CI integration and PR feedback spec

## Context

A report written to a file nobody opens has the value of no report. The place
where acting on a finding is cheap is the pull request, and getting a finding
there is the only part of this system that has to speak somebody else's protocol.

Two obvious implementations are both wrong in ways that take a while to show.
Posting a new comment per run buries the current state under a history nobody
reads — review blindness with a notification attached. Listing every affected
subject turns one token change into three hundred lines, which is the same
blindness produced by volume instead of by depth.

## Decision

**One comment per project, found by an invisible marker and updated in place.**
A new comment per run is refused. The marker is carried in the rendered body
itself and printed by `variance comment --config <path> --marker`, so any
platform's poster can find its own comment without this project knowing anything
about that platform. It names the config's `project`, because a repository that
gates one pull request with two configs runs two posters, and one marker for
both made them rewrite each other's docket; the alternative, one comment holding
every project's docket, would need one job to wait for all the others before it
could render. The pictures a comment shows are pushed per project too, so one
project's push cannot replace what another's comment links.

**Amended 2027-01-01: where the operator asks, up to three review comments repeat
part of it on the edited files.** The project's one comment in the conversation
alone holds the verdict, the box and the whole list. A review comment says which
changed components an edited file reaches, with a picture, and is found by a
marker that names the project and by the file it is on, so a later run edits it. Three is
the most a project has on a pull request over all its runs, unless two of them overlap. It is off by
default, because each one opens a conversation, and a repository that requires
them resolved would hold the merge on it. It sits on a line only when the file
has one changed block, because the walk knows no line. `variance comment` chooses
that line too, from the pull request's diff, which the action fetches for it. In three public projects,
taking each commit and each story file it changed as one case, the nearest edited
file was the cause in 84 of 124.
So it says an edit *reaches* a component, never that it caused the change.

**The comment leads with causes and counts collateral.** One token change
reaching 300 subjects is one review item with a count, never 300 lines. Each
entry names the component, the file, and how much it displaced.

**Amended 2027-01-01: the first three causes are open, each with one
picture.** Asked by the owner, 2027-01-01: several image diffs are visible
without expanding anything when a change has several causes, and never dozens.
One open cause left the pictures of the others behind a click. Each open cause
may cost a picture of height, and the report link stands under the last of them, so the
number is small; three is also how many pictures the block of changes with no
import path shows, which bounds the open part at six. The rest are counted there
and listed in the fold. A subject is pictured once, where it is first met, and a
cause with no picture left to show, because its subjects are pictured above or
have none, is named without one.

A change the run named no cause for opens too, after the named ones and inside
the same three, so a run that named no cause still shows what changed.
Its line starts with "Changed:", names the subject and its largest region, and
says no cause was named, because the largest region is a size and after "Cause:"
it would be an attribution nobody made. A moved identity ([ADR-0090](0090-a-moved-identity-is-a-cause-not-a-verdict.md))
may be why it changed, so that section stands above the first such change.

**The action renders nothing itself.** The body comes from `variance comment` —
the same binary the exit code comes from — so the docket on a pull request and
the output of `report` cannot describe one run differently. The alternative was
tried and removed: a script inside the action that reached into the CLI's `dist/`
layout to import the renderer, coupling the action to a build path that is not a
published contract.

**Committing baselines back is opt-in, off by default, and signed as a bot.** A
tool that rewrites a contributor's branch without being asked is a tool people
disable. It is off for a second reason specific to this project: the action passes
`--all --include-changed`, so enabling commit-back accepts *changed* subjects as well as new ones —
the regression the check found is promoted to the baseline by the run that found
it, and the next run is green. Turned on carelessly, the gate has become a
recorder (ADR-0017).

**Nothing is uploaded anywhere the operator did not configure.** The only thing
the example workflow sends anywhere is an artifact upload to the instance already
running the job, and it is commented as the operator's decision.

**One integration is built; the rest is documentation.** A composite action for
GitHub Actions, because that is where this runs. For everything else the exit
code is the whole gate, so the only platform-specific part is the poster —
written down for Bitbucket Pipelines in the CLI README as three API calls, not
shipped as a second integration nobody has run.

## Consequences

**`pull_request`, never `pull_request_target`.** A fork's run gets a read-only
token, so the docket cannot be posted on a pull request from a fork. That is a
real limitation and the correct trade: `pull_request_target` would run the fork's
own build, collector and dependencies with a token that can write to this
repository. The comment step warns and continues, and the verdict still arrives
as the exit code, which no token can change.

**The marker that named no project is adopted, not abandoned.** Dockets rendered
before the marker named a project carry `<!-- variance-authority: pr-docket v1 -->`.
The poster takes a comment carrying it over when none carries the project's own,
so an open pull request keeps one comment through the upgrade. Only the gate that
wrote it adopts it: a job that never commented before turns adoption off, because
the old docket is another gate's, and taking it would replace that docket or, on
a clean run, clear it. A poster written for another platform adopts it the same
way, or posts a second comment beside the old one once.

**A pinned container, not `ubuntu-latest`.** A durable baseline is machine-bound
(ADR-0011), so a suite pinned to a moving image goes `incomparable` on somebody
else's schedule — every baseline invalidated by an infrastructure update nobody
in the repository approved.

**None of it has ever run.** Not one execution against a real pull request. The
example workflow in this repository additionally gates every step on a
`variance.config.json` that this repository does not commit, so merging it does
not change that: its first real execution prints a notice and stops. Closing this
needs a project with a config, or a step that builds the Storybook case and
points at its own. Tracked in the checkpoint, where unexercised claims live.

**Commit-back refuses three ways before it pushes** — no baselines to commit, no
head branch, or a workspace sitting on a detached merge ref — because pushing
from a merge ref would rewrite the contributor's branch with the merge. Written,
and like the rest of this, never executed.
