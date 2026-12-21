# TLA+ for design

A model checks a decision against a promise. It earns its place during
[refine](refine.md) when the right answer depends on the order of steps, or on
evidence that one step leaves and another reads: a second restore can erase what
the first preserved, and a fold can accept two valid records that never belonged
to one run. The [`tla-design` skill](../skills/tla-design/SKILL.md) is the
method. This page holds its reasons, the commands and the plans that exist.

## Why the framing comes first

TLC explores what it is given. A model written from the code proves that the
code does what it does, and the usual ways to end up there are quiet:

- **The expectation repeats the decision.** When the invariant and the policy
  share one eligibility predicate, a mistake in the predicate is in both, and
  every state passes. What the world supports is written from the scenario, and
  the policy never appears in it.
- **An unknown is given a value.** A reading that could not be taken, one that
  found nothing and an old one are three states. A model that has two of them
  cannot show the third being mistaken for either.
- **The claim is wider than its evidence.** "The file passed" is about a tree, a
  base, a configuration and an inventory. Name the ones that change the answer
  and leave out the runner's internals.
- **Asking and answering happen at once.** With no state in between, no other
  process can act there, and the race that was the reason for the model is
  outside it.
- **Nothing can go wrong.** A model whose wrong policies were never refuted has
  shown only that it can finish.

Start from a scenario in the task or a recorded case; for a recorded test,
`yarn variance story --file ... --name ...` gives the inputs and steps that
occurred. The requirement decides what should happen on the paths that were not
recorded. For the local budget it says what the edit loop owes: the tests the
developer just wrote run first and are charged first. A checker that only
measured use of the ceiling would approve a run that misses them.
[#2862](https://github.com/Variance-Authority/variance-authority/issues/2862)

## Why every model refines the contract

A model with laws of its own is only as right as the person who wrote the laws.
Mapping its state onto
[`EvidenceClaims`](../../tools/tla-test-plans/evidence/EvidenceClaims.tla) asks
the same two questions of every decision in the product: is each claim backed by
an applicable reading, and is each question answered or named as a gap. A model
that cannot be mapped is telling you which of the two its frame left open.

The checker reads the edge from the model and holds it. It refuses a plan whose
model has no `INSTANCE` of a contract, whose passing policy does not check
`Refines`, or whose wrong policies are refuted only by laws of the model's own.
The last one is the test of the mapping: a mapping can satisfy the contract by
claiming nothing, and then no wrong policy breaks it.

Where the contract itself is too weak to refuse a wrong belief, strengthen the
contract. The same check then runs over every model below it, and one that no
longer refines has a decision to look at.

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
A module sits beside its replay's fixtures or beside the contract; TLC finds the
contract from both. A file-level or `describe`-level test comment can name the
plan. The declaration is what the verifier discovers and passes to TLC, and the
test runner reads the concrete fixtures and checks the implementation during the
replay step.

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

## One plan, step by step

[The edges](variance-pyramid.md#the-edges) lists every plan with what its step is
asked. The [queue handoff](../../tools/tla-test-plans/queue-handoff.json) shows how
an action in a model names a step in the code. `Plan` is `shardsOutput` writing
the reading before the workflow uploads it. Each `Consume` is `selectSuite`
reading that artifact before `shardOf` assigns a part. The replay starts with
three collected files, two recorded at equal durations, and varies whether the
planner or a shard can read the tested ref. It reads a missing artifact in a
separate case. It fails if the reader drops the tested decision:
`test/total.test.ts` enters a shard when only its mainline run earned reuse.
