# TLA+ for design

A model checks a decision against a promise. It earns its place during
[refine](refine.md) when the right answer depends on the order of steps, or on
evidence that one step leaves and another reads: a second restore can erase what
the first preserved, and a fold can accept two valid records that never belonged
to one run. The [`tla-design` skill](../skills/tla-design/SKILL.md) is the
method. This page holds what a replay has to show, the commands and one plan
read step by step.

A recorded test is a good place to start a frame: `yarn variance story --file ...
--name ...` gives the inputs and steps that occurred. The requirement decides
what should happen on the paths that were not recorded. For the local budget it
says that the tests the developer just wrote run first and are charged first; a
model that only measured use of the ceiling would approve a run that misses
them. [#2862](https://github.com/Variance-Authority/variance-authority/issues/2862)

## Replay the disputed transition

The model describes what should happen. A recorded test shows what happened
when the implementation ran. Translate a witness into the smallest real
scenario that crosses the boundary. Assert the exact output plus any evidence
identity that must survive it. Pass the case, as it was imported, to `replaying`
from [tools/tla-plan-replaying.ts](../../tools/tla-plan-replaying.ts) in the test
that runs it, and read the case from what `replaying` returns: the plan job counts
a case as run when a passing test names it this way, and hands the test a wrong
answer in the returned case to see that it fails. When a production fix is needed, reproduce the
failure at that assertion before editing production code. When adding a pin for
existing behavior, briefly substitute the wrong decision and check that the
replay catches it.

After a partial rerun, go straight to ordinary repin when checking persisted
carry provenance. Another `carry take` revalidates the new commit and can hide
the loss of the older sibling's evidence. [PR #2849](https://github.com/Variance-Authority/variance-authority/pull/2849)

## Run the plan

Use the shared declarations in [tools/tla-test-plans](../../tools/tla-test-plans).
A file-level or `describe`-level test comment can name the plan. The declaration
is what the verifier discovers and passes to TLC, and the test runner reads the
concrete fixtures and checks the implementation during the replay step.

The verifier holds every passing policy to
[`EvidenceClaims`](../../tools/tla-test-plans/evidence/EvidenceClaims.tla)
itself, and a model that does not define `readings`, `claims`, `requested`,
`gaps`, `pending` and `published` does not run. It also refuses a plan whose
wrong policies are refuted only by laws of the model's own: a model can satisfy
the contract by claiming nothing, and then no wrong policy breaks it. And it
refuses a plan with no link to the code: one check has to write cases, and each
replay has to name a file of them.

Where the contract is too weak to refuse a wrong belief, strengthen the
contract. The same check then runs over every model below it.

From the repository root, put Java 21 on your PATH and download the TLC
artifact pinned in [tools/tla-toolchain.json](../../tools/tla-toolchain.json).
The [CI action](../../.github/actions/tla-test-plans/action.yml) provisions both.

```bash
tla_jar="$PWD/node_modules/.cache/variance-authority/tla2tools.jar"
mkdir -p "$(dirname "$tla_jar")"
tla_url=$(node -p "require('./tools/tla-toolchain.json').url")
curl --fail --silent --show-error --location "$tla_url" --output "$tla_jar"
node tools/tla-plan.mjs --java java --jar "$tla_jar" --wrong-cases "$PWD/node_modules/.cache/variance-authority/wrong-cases.json" tools/tla-test-plans/shard-fold.json
node tools/tla-plan-replays.mjs --wrong-cases "$PWD/node_modules/.cache/variance-authority/wrong-cases.json" tools/tla-test-plans/shard-fold.json
```

Verification reads the committed witnesses and compares them byte for byte
with the model output. The replay step runs by path so selection cannot skip
a test of selection itself. It fails on an exported case that no passing replay
of the plan named, and prints the case.

Then it checks that the replays compare the answers. A plan lists under `answers`
the fields of a case its model decides; the rest is the question the model was
asked. TLC also exports the cases of each wrong policy, and the step pairs them
with the right ones by question, puts one wrong field at a time into a case and
runs its replays again. When every replay of the case still passes, none of them
compares that field, and the step names it. One field at a time, because a policy often changes
several together, and a replay that compares one of them would hide the others.
A wrong answer the replay notices says only that: it does not show that wrong
code would be caught. Three things are left to review: an answer no wrong policy
changes, a comparison that accepts more than the model's answer, and a model
that is wrong in the same way as the code.

After a deliberate contract change, regenerate the affected witnesses in the
same shell, inspect the fixture diff, then verify and replay again.

```bash
node tools/tla-plan-regenerate.mjs --java java --jar "$tla_jar" tools/tla-test-plans/shard-fold.json
```

Report model states, counterexamples and actual implementation replays
separately. Only real execution counts as runtime evidence.

## One plan, step by step

[The edges](variance-pyramid.md#the-edges) lists every plan with what its step is
asked. The [queue handoff](../../tools/tla-test-plans/queue-handoff.json) shows how
an action in a model names a step in the code. It ends where a file is assigned to
a shard, so assignment is all it claims. `Plan` is `shardsOutput` writing
the reading before the workflow uploads it. Each `Consume` is `selectSuite`
reading that artifact before `shardOf` assigns a part. The replay starts with
three collected files, two recorded at equal durations, and varies whether the
planner or a shard can read the tested ref. It reads a missing artifact in a
separate case. It fails if the reader drops the tested decision:
`test/total.test.ts` enters a shard when only its mainline run earned reuse.
