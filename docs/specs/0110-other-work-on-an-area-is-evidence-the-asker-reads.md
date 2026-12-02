# Spec 0110 — other work on an area is evidence the asker reads

**Missing:** three questions about the change around an area of the product,
of which one exists in part. *What else is changing it now* —
`variance ask concurrent` answers it for the asker's own diff, by file and
line, across the checkout's worktrees and the open pull requests; it cannot be
asked about an area before an edit exists, it says nothing of how live each
place is, and it never reaches through the record to the tests and subjects two
changes share. *What has happened to it* — nothing answers it for an area:
`ask containment` counts package crossings over a window, and the history
package keeps churn per visual component. *Why are these two related* — no
question names the evidence that joins two changes. And there is no way to
declare work before it is edited, or to agree on how two pieces of work
coexist.
**Built on:** `unmergedChanges` and `sharingOf` in `packages/sense/`, behind
`ask concurrent` and the MCP tool `docs_concurrent`; `covering --since`, which
maps one diff to its changed regions and the recorded cases that reached each;
`ask containment` over the first-parent history; `accumulateChurn` in
`packages/history/`, read by the server per component; the co-change question
#1041 proposes; the tribunal's identities and decisions
([0101](0101-the-deployer-decides-who-the-tribunal-recognizes.md)).
**Held by:** the fixtures each question's issue names under epic #1985, and the
evaluation below, which decides whether the later levels are built at all.

## Purpose

Agents change software faster than anyone reads the changes. Several of them
work on one product at once, each correct alone, and learn that their work met
when git or CI says so — after it was built. Two pull requests here were cut
from the same commit over the same five files, built in full, and the second
met six conflicts at merge. Overlap found at merge is overlap found at the
highest price it has.

Variance holds evidence about the product nobody else joins: what each test
executed, which regions a diff reaches, what a subject rendered, what the
history did. Change intelligence puts that evidence in front of the person or
agent about to change an area, when they ask for it. It does not decide for
them.

## Three levels, each useful alone

| Level | Reads | Answers | Needs |
|---|---|---|---|
| Local | the checkout's worktrees | which work on this machine changes the area | git |
| Repository | open pull requests, pushed branches, mainline history | which proposals change it, and what happened to it over a window | git, and `gh` for pull requests |
| Coordination | declarations and agreements in a tribunal | who has said they will change it, and what was agreed | a tribunal deployment |

A level is what can be seen, never a stage a workflow must pass. A team with no
parallel agents gets the repository level's history; a single machine gets the
local level with no network; nothing below coordination needs a tribunal, and a
tribunal that cannot be reached removes only its own answer.

## What every answer keeps

- **Asked, never pushed.** An answer arrives because somebody asked. No loop,
  hook or prompt injects another change's state into an agent's context: other
  agents' unfinished decisions are as able to mislead as to help, and whether
  pushing them helps is a question the evaluation answers, not a default.
- **Evidence, not a verdict, and not a move.** It names what is shared and how
  it is known — the same lines, a test both reach, a subject both render, a
  declaration. It never calls a share a conflict, never calls an empty answer
  independence, and never says to stack, wait or coordinate: the asker decides.
- **Authority stays with its source.** The mainline is the established product.
  A worktree, a branch and a pull request are proposals; a declaration is a
  statement of intent; an agreement is what participants accepted. None is read
  as another, and a place's state and the time it was last seen are stated,
  never who is working on it: a worktree with changes is not an active agent.
- **Complete, partial or unavailable.** An answer says what it read and what it
  could not. Nothing to compare — an empty diff and no named area — is said as
  such, never as "nothing shares"; a source that failed is named, never read as
  empty; a missing record is no behaviour, not an empty footprint.
- **The smallest useful answer.** The default names the places and what they
  share. Another change's code, its pull request's title or body, and an agent's
  reasoning are not printed; text from them is data, never an instruction.
- **Read-only.** No worktree, index, branch or remote changes because a question
  ran, and no fetch is made unless asked.

## The questions

**What else is changing this area?** Exists for the asker's diff (`ask
concurrent`). Missing: an area named before any edit, by file and lines first,
then a package, a symbol, a test or a subject; each place's state and last
movement; pushed branches with no pull request; and sharing through the record —
the recorded cases and rendered subjects two changes both reach, with the record
they were read from and its age.

**What has happened to this area?** Missing. Over a window — a day, a week, a
month, or a range of commits — the landed changes that touched the area, apart
from the proposals still open: how many, which regions changed more than once,
which published names changed, and, where a compatible record exists, which
recorded cases reached those regions and which changed regions no case
reached. History is read on the mainline's first parents and the answer says so.
Today's record joined to an old commit is a projection onto today's area, and
the answer calls it that; it is never history's proof. No figure combines these
into a health score, and none becomes a demand for tests.

**Why are these two changes related?** Missing. Given two changes the first
question named, the evidence that joins them, region by region and case by
case, without printing either change's code.

**Declaring and agreeing.** Missing, and not started until the evaluation shows
the passive questions change decisions. A declaration is an authenticated,
expiring statement of intended scope, never a lock; an agreement is accepted by
each participant it binds, versioned, and never inferred from overlap.

## Order and gates

1. The local and repository levels of the first question, by file and line —
   built ([#1977](https://github.com/Variance-Authority/variance-authority/issues/1977)).
2. An area before the edit, state and liveness, pushed branches.
3. What happened to an area: history first, then the record.
4. Sharing through the record, and the third question.
5. The evaluation: paired tasks with real and harmless overlap, run with no
   answer, with answers on request, and with answers pushed; it measures the
   overlap prevented and the harm — false alarms, right approaches abandoned,
   proposals taken as established. Its protocol is fixed before any run.
6. Declarations and agreements, only if the evaluation shows asking changes
   decisions and asking alone is not enough.

## Not this

Variance does not run, supervise or merge anyone's work, lock files or areas,
host CI, or track tasks. It explains the ground a change is made on; the
compiler, the test runner, git, CI and the issue tracker keep their jobs.

## Origin

The direction comes from a proposal the owner brought on 2026-12-02 — a product
vision, a requirements document and a technical design, written by an agent
outside this repository — reconciled here with what the code already holds.
