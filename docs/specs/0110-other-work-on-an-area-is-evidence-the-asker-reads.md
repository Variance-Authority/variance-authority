# Spec 0110 — other work on an area is evidence the asker reads

**Missing:** two questions about the change around an area of the product, of
which one exists in part. *What else is changing it now* —
`variance ask concurrent` answers it for the asker's own diff, by file and
line, across the checkout's worktrees and the open pull requests; it cannot be
asked about an area before an edit exists, it says nothing of how live each
place is, and it never reaches through the record to the tests two changes
share. *What has happened to it* — nothing answers it for an area: `ask
containment` reads the first-parent history only to count package crossings
over a window.
**Built on:** `unmergedChanges` and `sharingOf` in `packages/sense/`, behind
`ask concurrent` and the MCP tool `docs_concurrent`; `covering --since`, which
maps one diff to its changed regions and the recorded cases that reached each;
`firstParentChanges` and `firstParentChangesBetween` in
`packages/sense/src/commit-changes.ts`, what each first-parent commit touched,
which `ask containment` already reads — paths only, renames not followed;
`changeOfDiff` and `changeInRecord`, which give a commit's changed lines in the
numbers of another commit; the co-change question #1041 proposes;
for the subject view only, `accumulateChurn` in `packages/history/`, which
counts visual observations per component.
**Held by:** the tests each sub-issue of epic #1985 names, and the evaluation
below, which decides whether pushing answers and coordination are built at all.

## Purpose

Agents change software faster than anyone reads the changes. Several of them
work on one product at once, each correct alone, and learn that their work met
when git or CI says so — after it was built. #1610 and #1623 were cut from the
mainline 39 commits apart (four on its first parents), over eight of the same files; both were built in
full, and the second met six conflicts at merge. Overlap found at merge is
overlap found at the highest price it has.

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
| Coordination | declarations and agreements | who has said they will change it, and what was agreed | a decision of its own, below |

A level is what can be seen, never a stage a workflow must pass. A team with no
parallel agents gets the repository level's history; a single machine gets the
local level with no network; a coordination service that cannot be reached
removes only its own answer.

## What every answer keeps

- **Asked, never pushed.** An answer arrives because somebody asked. No loop,
  hook or prompt injects another change's state into an agent's context: other
  agents' unfinished decisions are as able to mislead as to help, and whether
  pushing them helps is a question the evaluation answers, not a default.
- **Evidence, not a verdict, and not a move.** It names what is shared and how
  it is known — the same lines, a test both reach, a declaration. It never calls
  a share a conflict, never calls an empty answer independence, and never says
  to stack, wait or coordinate: the asker decides.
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
then a package, a symbol or a test, each resolved by the stage that already owns
it — the manifest, the index, the record — and never derived again inside the
question; each place's state and last movement; pushed branches with no pull
request; and sharing through the record — the recorded cases two changes both
reach, with the record they were read from and its age. For any place it
names, the detail is the shared lines `sharingOf` already gives and, once
sharing through the record exists, the shared cases — never a second question,
and never either change's code.

**What has happened to this area?** Missing. Over a window — a day, a week, a
month, or a range of commits, two weeks by default — the landed changes that
touched the area: `firstParentChanges` picks the commits and files, and
`changeOfDiff` and `changeInRecord` give each one's lines in today's numbers, so
the question derives neither;
apart from the proposals still open: how many, which regions changed more than
once, which published names changed, and, where a compatible record exists,
which recorded cases reached those regions and which changed regions no case
reached. Today's record joined to an old commit is a projection onto today's
area, and the answer calls it that; it is never history's proof. A file renamed
inside the window is two paths to the history reader, so an area that crosses a
rename is answered as partial, naming the cut. Its cost is one `git log` per
window and two diffs per kept commit, each limited to the area's files: the
commit against its parent, which `changeOfDiff` reads, and the commit against
today's tree, which `changeInRecord` needs to carry those lines into today's
numbers. No figure
combines these into a health score, and none becomes a demand for tests.

## Order and gates

1. The asker's diff against worktrees and open pull requests, by file and line —
   built (#1977, open until its two-week measurement of how often an asked
   change has a sharing neighbour is written).
2. An area before the edit (#1986), state and liveness (#1987), pushed branches
   (#1989).
3. What happened to an area: history first, then the record (#1990).
4. Sharing through the record (#1991).
5. The evaluation (#1992) — whether the awareness Palantír and Crystal give
   ([prior art](../context/prior-art.md), "Parallel changes seen before the
   merge") helps agents here or misleads them: paired tasks with real and harmless overlap, run with no
   answer, with answers on request, and with answers pushed; it measures the
   overlap prevented and the harm — false alarms, right approaches abandoned,
   proposals taken as established. Its protocol is fixed before any run.

Declarations and agreements are not a step of this order but a decision of
their own, with its own idea loop, taken only if the evaluation shows asking
changes decisions and asking alone is not enough. Saying who will change an
area is first the forge's and the tracker's — a draft pull request, an issue's
assignee — so that decision first shows why those cannot carry it, and only
then whether a tribunal should. A declaration would be an authenticated,
expiring statement of intended scope, never a lock; an agreement would be
accepted by each participant it binds, and never inferred from overlap.

## Not this

Variance does not run, supervise or merge anyone's work, lock files or areas,
host CI, or track tasks. It explains the ground a change is made on; the
compiler, the test runner, git, CI and the issue tracker keep their jobs.

## Origin

The owner set the direction on 2026-12-02: "I would develop this as Variance
Change Intelligence, with coordination as an optional extension rather than a
prerequisite", three levels each of standalone value, from a product proposal
written outside this repository. It is reconciled here with what the code
already holds.
