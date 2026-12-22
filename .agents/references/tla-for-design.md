# TLA+ for design

Consider TLA+ during [refine](refine.md) for a disputed transition involving
action order or evidence crossing a boundary. A second restore can erase proof
that the first one preserved. A fold can accept two individually valid records
that never belonged to one run. Model the decisions that could produce those
outcomes.

Start from the product promise and place the model in the
[Variance pyramid](variance-pyramid.md).

## Model the contract

Start with a scenario from the task or a named recorded case. Read the story
to establish the inputs and transitions that occurred. For a test with a
recording, use `yarn variance story --file ... --name ...` and keep the case
name and revision with the evidence. Use the requirement to decide what
should happen on a different path, including when evidence is unavailable.

Draw the actions by what each step can read and write. Keep identities that
change the answer, such as the checked tree, observed commit, suite inventory
or shard input record. Abstract away runner and library internals. Compose a
larger process through the facts each step hands to the next. Preserve an
unknown value separately from an observed empty set.

Write expected outcomes independently of the transition's decision rule. If
both use the same eligibility predicate, the invariant can repeat the mistake
in the model. Bound the domain around the decision, then make TLC reject a
plausible wrong policy for the invariant you intended. Check that the normal
policy reaches the disputed transition and that the export contains its witness.
Keep interactive exploration small and measure it separately from Java startup
and the real runner.

For the local budget, start with the result the edit loop owes. The first
wave runs added and edited tests, and their recorded time comes out of the
budget for further tests. A checker that only measures use of the ceiling
can approve a run that misses the very test its developer just wrote.
[#2862](https://github.com/Variance-Authority/variance-authority/issues/2862)

## Replay the disputed transition

The model describes what should happen. A recorded test shows what happened
when the implementation ran. Translate a witness into the smallest real
scenario that crosses the boundary. Assert the exact output plus any evidence
identity that must survive it. When a production fix is needed, reproduce the
failure at that assertion before editing production code. When adding a pin for
existing behavior, briefly substitute the wrong decision and check that the
replay catches it.

After a partial rerun, go straight to ordinary repin when checking persisted
carry provenance. Another `carry take` revalidates the new commit and can hide
the loss of the older sibling's evidence. [PR #2849](https://github.com/Variance-Authority/variance-authority/pull/2849)

## Run the plan

Use the shared declarations in [tools/tla-test-plans](../../tools/tla-test-plans).
Keep a standalone module beside the replay fixtures. When several refinements
share one contract, keep the modules together beside the declarations. A file-level or
`describe`-level test comment can identify the contract. The declaration is
what the current verifier discovers and passes to TLC. The test runner reads
concrete fixtures and checks the implementation during the replay step.

From the repository root, put Java 21 on your PATH and download the TLC
artifact pinned in [tools/tla-toolchain.json](../../tools/tla-toolchain.json).
The [CI action](../../.github/actions/tla-test-plans/action.yml) provisions both.

```bash
tla_jar="$PWD/node_modules/.cache/variance-authority/tla2tools.jar"
mkdir -p "$(dirname "$tla_jar")"
tla_url=$(node -p "require('./tools/tla-toolchain.json').url")
curl --fail --silent --show-error --location "$tla_url" --output "$tla_jar"
node tools/tla-plan.mjs --java java --jar "$tla_jar" tools/tla-test-plans/shard-fold.json
node tools/tla-plan-replays.mjs tools/tla-test-plans/shard-fold.json
```

Verification reads the committed witnesses and compares them byte for byte
with the model output. The replay step runs by path so selection cannot skip
a test of selection itself.

After a deliberate contract change, regenerate the affected witnesses in the
same shell, inspect the fixture diff, then verify and replay again.

```bash
node tools/tla-plan-regenerate.mjs --java java --jar "$tla_jar" tools/tla-test-plans/shard-fold.json
```

Report model states, counterexamples and actual implementation replays
separately. Only real execution counts as runtime evidence.

## Repository examples

| Decision | Executable plan | Contract |
| --- | --- | --- |
| Merge queue selection and placement | [Queue reuse](../../tools/tla-test-plans/queue-reuse.json) | Reuse requires applicable evidence. Collected files still go to shards unless independently skipped. |
| Merge queue handoff | [Queue handoff](../../tools/tla-test-plans/queue-handoff.json) | When one shard cannot read Git, it uses the planner's admission set. Without the reading it refuses. |
| PR selection across pushes and rebases | [Top-up](../../tools/tla-test-plans/pr-top-up.json), [lifecycle](../../tools/tla-test-plans/pr-top-up-lifecycle.json) | Retained observations keep their original commit. A partial run never earns credit for an unrun sibling. |
| Local test admission | [Budget admission](../../tools/tla-test-plans/budget-admission.json) | Added and edited tests run in the first wave. Their recorded time is charged before the budget admits other tests. |
| Shard record landing | [Shard fold](../../tools/tla-test-plans/shard-fold.json) | Different known starting records refuse the fold. A refused fold leaves the destination intact. |
| Runs of `proves` that go at once | [Served text](../../tools/tla-test-plans/proves-served-text.json) | A break is judged only by a test that ran the broken region in that run's own text. A break that said nothing beside other runs goes again alone, where a stop also counts when something else of the file ran the region. |

The queue handoff plan's `Plan` action is `shardsOutput` writing the reading
before the workflow uploads it. Each `Consume` action is `selectSuite`
reading that artifact before `shardOf` assigns a part. The replay starts with
three collected files, two recorded at equal durations, and varies whether
the planner or a shard can read the tested ref. It reads a missing artifact
in a separate case. The reuse decision and the later fold have their own
plans. The handoff replay fails if the reader drops the tested decision:
`test/total.test.ts` enters a shard when only its mainline run earned reuse.
