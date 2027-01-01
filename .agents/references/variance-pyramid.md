# The Variance pyramid

Variance helps people and agents understand a software change well enough to
choose what to inspect, run, review or approve. An answer carries what was
observed, which subject and version it applies to, and where the evidence ends.
The product composes evidence from the tools that already own it.
[First principles](../../docs/first-principles.md) ·
[Why Variance answers can differ](../../docs/evidence-field.md)

It is a pyramid because each level is a refinement of the one above. The lower
level has more steps, more state and more ways to fail, and every behaviour it
allows is still one the upper level allows. So a promise is written once, at the
top, and every level below says only how its own state is read as that promise.

CI proves the decision level and samples the execution level. TLC checks every
state of a model inside its bounds. The code is run only on the cases the model
exports. Each case is a question and the model's answers, and the
[replay harness](../../tools/tla-replay.ts) compares every answer with what the
code did, so a replay cannot leave one out. A model that is wrong in the same way
as the code still passes. Each decision is proved from inputs its own plan makes
up, so two in a row are proved apart, except where a plan joins them. The
[queue chain](../../tools/tla-test-plans/queue-chain.json) joins four: reuse,
handoff, carry and fold each start from the claims and gaps the one before
published.

| Level | What it owns | How it refines the level above |
| --- | --- | --- |
| Promise | What a person can rely on when they decide about a change: [`EvidenceClaims`](../../tools/tla-test-plans/evidence/EvidenceClaims.tla). | — |
| Decision | What one step may answer from the evidence it can reach, with every stale, partial, foreign and missing case. | A mapping to the promise. TLC checks it for every reachable state inside the model's bounds. |
| Execution | A real command, runner and record on one path. | A replay of a case the model exported. The plan check refuses a case file no replay imports. A replay holds for the answers of that case and shows nothing about the paths between. |

Two things follow. A bug is a broken edge, and the level it broke at says what
to do: when the decision contradicts the promise, the design is wrong and every
caller has it; when the execution contradicts the decision, the code is wrong
and the replay is the red test. And a decision that maps to nothing has no claim
to be right, however many of its own laws it keeps.

## Start from a product question

| Question | Contracts that answer it |
| --- | --- |
| Where does this edit belong, and what could it affect? | Orientation and reach use source, Git and existing records. Selection narrows work where the evidence licenses it. |
| What actually happened, and what does the interface communicate? | Runtime, stories and attention record what ran or was addressed. Acquisition reaches named UI states, and presentation reads relationships in a live interface. |
| What changed, why, and can I trust the comparison? | Normalization preserves authorship. Materialization identifies the painter. Stability distinguishes disagreement from a reproducible change. Adjudication compares eligible readings, keeping signal, verdict and cause distinct. |
| What decision is needed, and what can carry forward? | Reports expose findings and gaps across CLI, MCP and review. A named reviewer owns approval. Retention and sharing preserve the identity of the evidence or decision another run reads. |

A question can enter at any row. A source reading can locate a test without
running it. A review can read a retained report without recapturing a page.
Compose at the boundary where identities meet. Coverage composition asks what a
larger case exercises beyond its constituent cases. Visual composition joins
subjects of one revision through the components they share. Each join answers
its own question and keeps the scope of its inputs.
[Compass blocks](../../.compass/variance-authority/CONTAINERS.md) ·
[Composition](../../docs/composition.md) · [Retained evidence](../../docs/sharing.md)

### Comparison, approval and retention

The [retained approval plan](../../tools/tla-test-plans/retained-approval.json)
requests the candidate under its painted renderer and the build renderer, and
asks for the decision on the approved subject and a different subject from the
same build. The [Tribunal replay](../../packages/tribunal/src/review.retention.tla.test.ts)
ingests a comparison, approves its candidate, reopens SQLite and the image
directory, and reads those scopes again after the build expires. The exact
renderer returns comparable bytes; the other renderer returns the baseline
as incomparable. The approval history still names the original build and subject.

## The promise

A step is asked about some questions, reads what evidence it can, and answers.
Two laws hold in every state.

- **Grounded.** Every claim is a reading that applies: the same subject, the
  same scope, the same question and the outcome that was seen. A measured
  absence is a claim. An old reading supports a claim about its own version and
  leaves a gap in the current one.
- **Accounted.** A published answer covers what was asked when it began. Each
  question with applicable evidence has its claim, and each one without has a
  gap that somebody is told about.

Most answers that people act on are claims in disguise, and the mapping is where
that becomes visible. A test left out of a run is the claim that it passes on
this tree. A cache hit is the claim that a fresh run would give this result. A
refusal is a gap with a name, which is why refusing is a correct answer and
exiting 0 over an unread file is not.

The product map above also carries obligations the promise does not state, such
as a time budget or who may approve. Those are laws of the decision that has
them, stated beside it.

## The edges

[Verifying a plan](tla-for-design.md#run-the-plan) refuses one that has no edge.

Each row is one step of the product and the plan that proves it refines the
promise. The first column is where in delivery it happens, and the header of the
plan's model says in plain words what it settles and what it leaves out. The gap
column is what the step says when it does not know.

| Step | Plan | Somebody acts on it by | Claim | Gap |
| --- | --- | --- | --- | --- |
| Local loop, pull request | [source-graph-selection](../../tools/tla-test-plans/source-graph-selection.json) | leaving a test out of a run | this test does not reach the updated package, on this graph | a missing record leaves the answer to the imports |
| Local loop, pull request | [selection-handover](../../tools/tla-test-plans/selection-handover.json) | running the tests a changed piece selects, and skipping the others | these tests concern this piece: by the record where it measured the file, else by the imports | a piece neither source holds is named, and the tests that read it are not known. At the gate everything runs instead if there is no record, or if the graph is out of date and neither the record nor a test's declaration holds a changed file. The local loop leaves by name the tests the evidence gives it and it does not run, and with no record every test it does not run |
| Local loop, pull request | [selection-outside-reach](../../tools/tla-test-plans/selection-outside-reach.json) | running the tests that a changed setup, harness or installed package selects, and skipping the others | these tests rest on this piece: by a declaration, by a recorded precondition, or by the files that import the package | a lockfile that cannot be compared or traced runs everything at the gate, and in the local loop it is named and the tests are left by name. A setup that only another suite declares, or that nobody declares, records or imports, has no known test, and the code does not name it yet (#2973). Nor does it name a recorded setup where no record is usable. A package that only a runner config names, as a string, reaches nothing until a declared file imports it |
| Local loop | [selection-loop](../../tools/tla-test-plans/selection-loop.json) | skipping a test on the next run, after edits, undos, commits, runs, stopped runs, branch switches and pulls | this test last passed over these same texts | a failed or unfinished test runs until it passes. The record keeps no text of a file it cannot measure, such as JSON, so a test that ran over an uncommitted one runs again until it has run over a committed one. Undoing such an edit runs it too |
| Local loop | [budget-admission](../../tools/tla-test-plans/budget-admission.json) | running the files that fit, and leaving the rest to CI | this test file concerns this change | a collected file the record never saw is not in the plan, and the run gives only the count |
| Pull request | [review-action-selection](../../tools/tla-test-plans/review-action-selection.json) | running only the files the action selected | this file has to run here, or does not | with no record that answers, imports choose the files |
| Pull request | [job-inputs](../../tools/tla-test-plans/job-inputs.json) | leaving out a command `variance job` recorded | nothing the command read then differs now, installed packages included | the command runs |
| Pull request | [own-change](../../tools/tla-test-plans/own-change.json) | leaving a test to `main` | only commits of `main` reach this test | the test runs |
| Pull request | [stacked-change](../../tools/tla-test-plans/stacked-change.json) | leaving a test to the pull request below | only commits of the base branch or of `main` reach this test | the base branch is not fetched: the test runs, and the output names the branch |
| Pull request | [pr-top-up](../../tools/tla-test-plans/pr-top-up.json) | leaving unselected tests unrun on a later push | this test was last seen at this commit, and is as it was | the test runs |
| Recording a run | [partial-spec](../../tools/tla-test-plans/partial-spec.json) | leaving a Playwright spec out of a later run | this run reached the whole spec, or did not; this case last showed what it enters in this run | the spec is recorded incomplete, so it runs |
| Pull request | [pr-top-up-lifecycle](../../tools/tla-test-plans/pr-top-up-lifecycle.json) | trusting a record folded from the last push's shards | each case's row stands at the commit it names | the case runs |
| Local loop | [record-move](../../tools/tla-test-plans/record-move.json) | skipping tests after the record moves to a newer mainline | this case last ran in this run, and entered these regions there | none: the mainline ran every case, and answers where no run of the checkout's still counts |
| Pull request | [shard-selection](../../tools/tla-test-plans/shard-selection.json) | leaving a selected file to another shard, or to the shard's other pass | this start runs this file, from the reading and the record the plan used | a shard with no reading, or with a record that is not the plan's, stops red |
| Landing a split run | [shard-fold](../../tools/tla-test-plans/shard-fold.json) | selecting from the folded record | this shard observed this file, from this start | the fold lands and names a shard whose start is unknown as unchecked; parts that do not belong together are refused, and the held record stays |
| Merge queue | [queue-reuse](../../tools/tla-test-plans/queue-reuse.json) | starting no shard for a file | this file passes on this merged tree | the file goes into a shard |
| Merge queue | [queue-handoff](../../tools/tla-test-plans/queue-handoff.json) | taking this shard's part of the queued commit's files | this file is assigned to this shard, from the reading the planner used | a shard with no reading, or a foreign one, is red |
| Merge queue | [queue-carry](../../tools/tla-test-plans/queue-carry.json) | landing a shard's results, and choosing the next run from them | this shard ran this file; this case last ran at this commit | a shard whose recording is not the planner's refuses, and its files have no result |
| Merge queue | [queue-chain](../../tools/tla-test-plans/queue-chain.json) | folding the queued commit's shards into one record | an earlier run answers for this file on this merged tree, or a shard ran it and the merged record holds it | a file whose shard refused or stopped is open, and the next selection runs it |
| The main branch | [mainline-revert](../../tools/tla-test-plans/mainline-revert.json) | opening the pull request that reverts a merge | this merge broke the main branch, and no earlier answer about it stands | nothing is opened, and the reason is said |
| Writing and checking tests | [test-growth](../../tools/tla-test-plans/test-growth.json) | writing the test that is missing | this case entered this version, and failed when the code was broken | an edited function no case has run since is named |
| Writing and checking tests | [proves-served-text](../../tools/tla-test-plans/proves-served-text.json) | trusting a test with a region, or writing the one that is missing | this test ran the broken region in this break's own text, and noticed it or passed | the break goes again alone, and one still unanswered reads `not judged` |
| Asking about the code | [daemon-question](../../tools/tla-test-plans/daemon-question.json) | changing code by an answer that carries no warning, while `variance daemon` runs | the index holds every edit made before the question | the update made for the question failed: the answer still comes, and says that it may be old |
| Asking about the code | [daemon-changes](../../tools/tla-test-plans/daemon-changes.json) | selecting tests from the daemon's list of changed files, without scanning the checkout | the list holds every file that differed when the run asked; a new file whose event was lost is missing until the look at the whole checkout every ten minutes | the daemon gives no list, and the run scans the checkout itself |
| Reading the record | [coverage-report](../../tools/tla-test-plans/coverage-report.json) | reading which lines no test entered | this line was, or was not, entered | an overwritten line is unknown |
| Reading the record | [run-in-part](../../tools/tla-test-plans/run-in-part.json) | restoring a test because a region lost it | this case stopped entering this region | a case that has not run since the file's code changed is listed as not measured |
| Visual review | [stability-sweep](../../tools/tla-test-plans/stability-sweep.json) | trusting a subject as stable | the first pair is unchanged; two captures agree, or disagree | a missing first capture fails the run, and a disabled sweep is refused |
| Visual history | [sweep-history](../../tools/tla-test-plans/sweep-history.json) | deciding whether an unstable subject still is | this sweep disagreed, and these since held | a logged run nobody examined |
| Visual history | [sweep-history-read](../../tools/tla-test-plans/sweep-history-read.json) | comparing figures on one page | every count is from one version of the record | none: a read answers whole |
| Visual review | [visual-evidence](../../tools/tla-test-plans/visual-evidence.json) | approving a change from its signals | the document changed, and the pixels did not | none: it asks only about the signals it was given |
| Visual review | [retained-approval](../../tools/tla-test-plans/retained-approval.json) | passing a build on an earlier approval | this image was approved for this subject and renderer | none: another renderer is answered as incomparable |
| Visual review | [accepted-difference](../../tools/tla-test-plans/accepted-difference.json) | asking a person about a change accepted earlier on this pull request | this difference from `main`'s picture was accepted, or was not and this moved | none: the run holds every picture it judges |

## Walk an edge down to a run

**Execution and test growth.** In the [admission example](../../docs/own-fewer-tests.md#turn-a-reported-bug-into-a-regression-test),
a zero cut and a cheap option must both hold. The original case supplies both,
so it can reach the decision and pass with either operator. The
[test-growth plan](../../tools/tla-test-plans/test-growth.json) rejects treating
that visit as an assertion and rejects borrowing it for a different version.
The [real recorder and CLI replay](../../packages/cli/src/commands/test-growth.tla.integration.test.ts)
asks about the edited line before rerunning. The old function visit still has
historical provenance, and the edited line has a recording gap. After the run,
the changed function has its own visit. Both model-derived inputs catch the
wrong operator. Restoring the original operator leaves all three cases passing
and recorded.

**A run of part of a spec.** The [partial spec plan](../../tools/tla-test-plans/partial-spec.json)
asks whether a Playwright run reached a whole spec file and which run last
showed what each of its cases enters. A case a filter left out, one a stopped
run never started, one that failed before its fixtures and one that passed in a
worker that died all leave no mark. The plan rejects reading that silence as a
whole file, counting only what the run planned, and taking a pass for evidence.
The [reporter replay](../../packages/playwright-test/src/partial-spec.tla.test.ts)
records every run and every pair of runs, and reads the kept rows back.

**Acquisition, stability and comparison.** The
[sweep plan](../../tools/tla-test-plans/stability-sweep.json) asks for the first
comparison and, for an explicit sweep, also asks whether the subject agreed
with its second reading. The
[replay](../../packages/cli/src/stability-sweep.tla.test.ts) checks an ordinary run
whose first capture is missing, a disabled sweep refused before acquisition
or history, and enabled sweeps of one subject with a successful first capture.
An unchanged first pair can coexist with a disagreement that holds the run
open. The replay checks what these runs send to history.

**Visual comparison.** The [visual plan](../../tools/tla-test-plans/visual-evidence.json)
models a pair of supplied rasters under one identity. Equal pixels support the
image verdict, while the changed document supports a separate finding. The
model rejects using matching pixels to fill an absent accessibility observation. The
[comparison replay](../../packages/observe/src/visual-evidence.tla.test.ts) checks these
signals through `observeRasters`. The [visual tutorial](../../docs/tutorial-ui-evidence.md)
shows the larger workflow with collection, approval and a saved report. The
comparison requests document and pixels. An explicit question about accessibility
would add an item to the answer scope.

**Evidence reporting.** The [coverage report plan](../../tools/tla-test-plans/coverage-report.json)
asks about three regions in one file. It rejects both dropping the gap and
reporting unknown reach as confirmed absence. The [CLI replay](../../packages/cli/src/commands/coverage-report.tla.integration.test.ts)
reads a real whole run followed by an edit and a partial run. The same answer
names a current visit, a region that no finished case reached, and a historical
visit that leaves the edited line unknown.

**Queue placement, fold and next base.** The
[queue and carry plan](../../tools/tla-test-plans/queue-carry.json) asks about
runner-discovered tests under the planner's placement and about case standing
after the next base advances. The
[queue replay](../../packages/cli/src/commands/queue-placement.tla.integration.test.ts)
runs both timed shards on a real tested merge. The same admission would miss
the only failing file if one shard fell back to count, so that shard refuses
before placing any files. The
[carry replay](../../packages/cli/src/commands/carry-lifecycle.tla.integration.test.ts)
checks the queue reading's identity on the recorded shard before folding.
It checks the partial run's case commits after repin and rebase. The unrun sibling keeps its older standing and still schedules its
file. Removing the first edit reschedules the earlier file after either base update.

## Selection at the gate

The [source graph plan](../../tools/tla-test-plans/source-graph-selection.json)
asks about a discovered test before reading the graph and its recording.
Whole applicable recording supplies evidence for a skip when the relevant
change was read and reached nothing. An incomplete recording leaves the
test eligible. When an install moves, a stale graph leaves its reach open
even if every test finished in the previous recording.

The [real selector replay](../../packages/cli/src/commands/select-install-graph.tla.integration.test.ts)
records a test with Vitest, changes its dependency and blocks the source
index update. The full run exhibits the failure the old graph would have
let the gate skip. With a current graph the package reaches its importer,
and with an install comparison that finds no move the existing record can
still support a skip.
