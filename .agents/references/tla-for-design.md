# TLA+ for design

A model checks a decision against a promise. It earns its place during
[refine](refine.md) when the right answer depends on the order of steps, or on
evidence that one step leaves and another reads: a second restore can erase what
the first preserved, and a fold can accept two valid records that never belonged
to one run. The [`tla-design` skill](../skills/tla-design/SKILL.md) frames
the decision, on top of
[the method we ship](../../packages/cli/skills/variance-testing/references/tla.md).
This page holds what a replay has to show, the commands and one plan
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
scenario that crosses the boundary. A replay is its own kind of test, and its
name says so: `*.tla.test.ts` in the unit suite, `*.tla.integration.test.ts` in
the integration suite. It declares its tests with `replays` from
[tools/tla-replay.ts](../../tools/tla-replay.ts), which hands the body the
question of each case and compares everything the model answered with what the
body observed. The body is not handed the answers, so it cannot forget to
compare one. Where the model answers with a set, return a `Set`,
made with `distinct`; a sequence
stays an array, because its order is part of the answer. When several cases are moments of
one costly history, `replaysTogether` asks them all in one test. A fact outside
the model stays an assertion in the body.

Keep a replay as cheap as the boundary allows: call the function that decides,
in process, and start a command or a runner only when that is the boundary in
dispute. When a production fix is needed, reproduce the failure in the replay
before editing production code.

A replay is no caller. Before moving code out of a function so that a replay
can drive it, ask which decision the model is of: that one is a pure function,
and the replay calls it. The loop that acts on it stays where it runs, and an
integration test covers it. `proves` had its rule for a second run inside a loop
of its own, which only the replay called from outside.
[PR #2957](https://github.com/Variance-Authority/variance-authority/pull/2957)

After a partial rerun, go straight to ordinary repin when checking persisted
carry provenance. Another `carry take` revalidates the new commit and can hide
the loss of the older sibling's evidence. [PR #2849](https://github.com/Variance-Authority/variance-authority/pull/2849)

## Run the plan

Use the shared declarations in [tools/tla-test-plans](../../tools/tla-test-plans).
A file-level or `describe`-level test comment can name the plan. The declaration
is what the verifier discovers and passes to TLC, and the test suites read the
cases it exports and check the implementation.

The verifier holds every passing policy to
[`EvidenceClaims`](../../tools/tla-test-plans/evidence/EvidenceClaims.tla)
itself, and a model that does not define `readings`, `claims`, `requested`,
`gaps`, `pending` and `published` does not run. It also refuses a plan whose
wrong policies are refuted only by laws of the model's own: a model can satisfy
the contract by claiming nothing, and then no wrong policy breaks it. And it
refuses a plan with no link to the code: one check has to write cases, and each
replay has to import a file of them, carry the kind in its name and declare its
tests with the harness alone.

Why a model exists is not in the model. A promise is one plain rule under
[promises](../../tools/tla-test-plans/promises), and a part such as
[selection](../../tools/tla-test-plans/selection.md) lists the promises it
keeps. "Decided in" names the ADR or the spec behind the rule, or says that there
is none, for the whole rule or for the part it names. A model links to its part with `\* Promises: ../selection.md`, and each
of its own laws names its promises above it, one to a line, with
`\* Keeps: ../promises/<name>.md`. So do `claims` and `gaps`, which the
contract's laws judge: `Grounded` the first, `Accounted` the second. The verifier
refuses a model that links to no part, and any of them with no link, or with a
link to a promise that is missing or that the part does not keep. Regenerating
prints, and does not refuse, a promise that nothing in the given plans links to. No tool reads "Broken when": a reviewer
checks that a wrong policy of a linked law is that failure. The owner decides
what a promise says, so an agent does not edit one to make a model pass.

Where the contract is too weak to refuse a wrong belief, strengthen the
contract. The same check then runs over every model below it.

Run these from the repository root, with Java 21 on your PATH. TLC is
[in the repository](../../tools/tla2tools.jar), so there is nothing to download.
To take a newer build, replace that file: every plan's test names it, so all of them run.

```bash
yarn vitest run --config vitest.integration.config.mts tools/tla-test-plans/shard-fold.integration.test.ts
yarn vitest run packages/cli/src/commands/shard-fold.tla.test.ts
```

Each plan has a test beside it that explores it and compares the committed cases
byte for byte with the model output. The test names every file TLC reads with
`/// <depends path="…" />`: the plan, its model, the models that one instances, and
the case files. The recording therefore chooses it when one of them changes, and
leaves it out when none does. The plan lists the models its own one instances
under `instances`. The test fails when TLC read another, and `yarn check` fails
when the test leaves out a file its plan declares. A change to the code chooses the replay and not this test, because TLC
never reads the code. The test runs no replay: a replay is an ordinary test, so the recording chooses it when
a change reaches the code or the case file it read, and the full suite runs them
all. A new plan needs its own copy of the test, with its own files named, and
`yarn check` refuses a plan without one. A new replay needs no wiring beyond its plan.

A model exports each case as `[question |-> [...], answers |-> [...]]`, and the
verifier refuses any other shape, so a field added to a model is compared or is
named as part of the question. Four things are left to review: a body that takes
an observation from the question or from the case file instead of the code, a
decision filed under `question`, a `Set` returned where the order matters, and a
model that is wrong in the same way as the code.

A replay that starts a program or reads a file it does not import names it with
`/// <depends path="…" />`, or the recording cannot choose the replay for it.

TLC stops a check after 30 s, and CI's runner is several times slower than a
desk machine. When a model takes seconds here, ask which histories no law can
tell apart, and leave out all but one of each. Show that the larger and the
smaller model give the same answers before the larger one goes.

After a deliberate contract change, regenerate the affected witnesses,
inspect the fixture diff, then verify and replay again.

```bash
node tools/tla-plan-regenerate.mjs --java java tools/tla-test-plans/shard-fold.json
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
