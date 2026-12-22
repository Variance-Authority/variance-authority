# The Variance pyramid

Variance helps people and agents understand a software change well enough to
choose what to inspect, run, review or approve. An answer carries what was
observed, which subject and version it applies to, and where the evidence ends.
The product composes evidence from the tools that already own it.
[First principles](../../docs/first-principles.md) ·
[Why Variance answers can differ](../../docs/evidence-field.md)

| Level | What it owns |
| --- | --- |
| Product promises | What a person can rely on when making a decision about a change. |
| Composed contracts | What each participant can observe, what it guarantees, and what it hands to the next participant. |
| Executions | Named cases, observed outcomes and recordings from real entry points. |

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
same build. The [Tribunal replay](../../packages/tribunal/src/review.retention.test.ts)
ingests a comparison, approves its candidate, reopens SQLite and the image
directory, and reads those scopes again after the build expires. The exact
renderer returns comparable bytes; the other renderer returns the baseline
as incomparable. The approval history still names the original build and subject.

## Refine the promise

Map concrete state and actions to what the upper contract observes. An internal
step can leave that projection unchanged. Include the subject, scope and outcome
in the mapping. Preserve the difference between a reading that found nothing,
a reading that could not be taken, and an older one that can still explain the
past. A narrower reading may still be useful, provided its claim stays narrow.

The executable [evidence rule](../../tools/tla-test-plans/evidence/EvidenceClaims.tla)
checks the support for definite claims. An answer accounts for the scope accepted
when its request started. Each requested item with applicable evidence has a supported claim. Each item
without applicable evidence has an explicit gap. A measured absence is a claim. A historical reading can support a statement
about its own version and leave a gap in the current one. The product map above
also describes obligations about stability, coverage of the planned subject set,
approval and retention. Those obligations have their own boundaries and checks.

## Check three paths against the same rule

**Execution and test growth.** In the [admission example](../../docs/own-fewer-tests.md#turn-a-reported-bug-into-a-regression-test),
a zero cut and a cheap option must both hold. The original case supplies both,
so it can reach the decision and pass with either operator. The
[test-growth plan](../../tools/tla-test-plans/test-growth.json) rejects treating
that visit as an assertion and rejects borrowing it for a different version.
The [real recorder and CLI replay](../../packages/cli/src/commands/test-growth.integration.test.ts)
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
The [reporter replay](../../packages/playwright-test/src/partial-spec.test.ts)
records every run and every pair of runs, and reads the kept rows back.

**Acquisition, stability and comparison.** The
[sweep plan](../../tools/tla-test-plans/stability-sweep.json) asks for the first
comparison and, for an explicit sweep, also asks whether the subject agreed
with its second reading. The
[replay](../../packages/cli/src/stability-sweep.test.ts) checks an ordinary run
whose first capture is missing, a disabled sweep refused before acquisition
or history, and enabled sweeps of one subject with a successful first capture.
An unchanged first pair can coexist with a disagreement that holds the run
open. The replay checks what these runs send to history.

**Visual comparison.** The [visual plan](../../tools/tla-test-plans/visual-evidence.json)
models a pair of supplied rasters under one identity. Equal pixels support the
image verdict, while the changed document supports a separate finding. The
model rejects using matching pixels to fill an absent accessibility observation. The
[comparison replay](../../packages/observe/src/signals.test.ts) checks these
signals through `observeRasters`. The [visual tutorial](../../docs/tutorial-ui-evidence.md)
shows the larger workflow with collection, approval and a saved report. The
comparison requests document and pixels. An explicit question about accessibility
would add an item to the answer scope.

**Evidence reporting.** The [coverage report plan](../../tools/tla-test-plans/coverage-report.json)
asks about three regions in one file. It rejects both dropping the gap and
reporting unknown reach as confirmed absence. The [CLI replay](../../packages/cli/src/commands/covering-overwritten.integration.test.ts)
reads a real whole run followed by an edit and a partial run. The same answer
names a current visit, a region that no finished case reached, and a historical
visit that leaves the edited line unknown.

**Queue placement, fold and next base.** The
[queue and carry plan](../../tools/tla-test-plans/queue-carry.json) asks about
runner-discovered tests under the planner's placement and about case standing
after the next base advances. The
[queue replay](../../packages/cli/src/commands/queue-placement.integration.test.ts)
runs both timed shards on a real tested merge. The same admission would miss
the only failing file if one shard fell back to count, so that shard refuses
before placing any files. The
[carry replay](../../packages/cli/src/commands/carry-lifecycle.integration.test.ts)
checks the queue reading's identity on the recorded shard before folding.
It checks the partial run's case commits after repin and rebase. The unrun sibling keeps its older standing and still schedules its
file. Removing the first edit reschedules the earlier file after either base update.

Keep the plan at the test file or describe boundary. Verify the models outside
the runner and read the measured replay separately from bounded model coverage.
[TLA+ for design](tla-for-design.md)

## Selection at the gate

The [source graph plan](../../tools/tla-test-plans/source-graph-selection.json)
asks about a discovered test before reading the graph and its recording.
Whole applicable recording supplies evidence for a skip when the relevant
change was read and reached nothing. An incomplete recording leaves the
test eligible. When an install moves, a stale graph leaves its reach open
even if every test finished in the previous recording.

The [real selector replay](../../packages/cli/src/commands/select-install-graph.integration.test.ts)
records a test with Vitest, changes its dependency and blocks the source
index update. The full run exhibits the failure the old graph would have
let the gate skip. With a current graph the package reaches its importer,
and with an install comparison that finds no move the existing record can
still support a skip.
