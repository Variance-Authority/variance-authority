---
name: tla-design
description: Frame what correct behaviour is, then prove it. Use before designing or fixing a step that acts on evidence another step, process or run left behind — test selection, carry, merge queue, fold, cache, lock, history, approval — where that evidence can be stale, partial, foreign or still being written. Covers the framing, a bounded TLA+ model that refines the evidence contract, and the replay on the real command.
---

# TLA+ design

A model proves the behaviour somebody framed, so the framing is the work. Do it
with the code closed: what the code does today is one of the policies on trial.

[Test behaviour with TLA+](../../../packages/cli/skills/variance-testing/references/tla.md),
in the skill we ship, is the method: when a model is worth it, the world, events,
laws and wrong policies, a complete example, the replay, and what to do when code
and model disagree. Read it first. This page adds what is particular to this
repository: the frame of a step that acts on evidence, and the contract every
model here refines. [TLA+ for design](../../references/tla-for-design.md) holds
our commands. A lesson that would help any project goes to the shipped page.

## 1. Frame the correct behaviour

Write the answers down, in this order, before any TLA+.

1. **Act.** Who acts on this step's answer, and what do they do or leave undone
   because of it? *The gate does not run `total.test.ts`.*
2. **Claim.** What has to be true in the world for that act to be right? Name
   its subject, scope, question and outcome. *`total.test.ts`, on this merged
   tree: does it pass? Yes.* A skip, a cache hit, a held lock and an empty list
   are all claims. A claim that needs two scopes is two claims.
3. **World and evidence.** List what is so whether or not anybody looked, and
   beside it what the step can read. For each thing it reads: who wrote it, for
   which scope, and every change in the world that ends its scope.
4. **Others.** What can happen between the reading and the act: another process,
   a crash halfway, a partial run, a rebase, an eviction, an edit.
5. **The right answer in every state.** One row for each state the evidence can
   be in: it applies, it is about another scope, it is missing, it cannot be
   read, it is still being written, two readings disagree. Evidence that applies
   is a claim. Everything else is a gap, and the row says who is told and what
   the gap costs: the test runs, the caller waits, the command refuses.
6. **Wrong beliefs.** The shortcuts somebody would write, each with the world in
   which it fails and what is lost there. *Equal trees have equal results:
   mainline tested this tree with another base, and a failure ships.*

The frame is finished when a reader who has never seen the code can fill in
row 5 and get the same answers. A row you cannot fill is the open decision: take
it to the requirement, never to the code.

One step reading its own input needs a plain test of the row that is wrong. A
model pays when the order of steps, or a second writer, decides which row you
are in.

## 2. Refine the contract

[`EvidenceClaims`](../../../tools/tla-test-plans/evidence/EvidenceClaims.tla)
is the promise at the top of the [pyramid](../../references/variance-pyramid.md),
and it has two laws. `Grounded`: nothing is claimed that no applicable reading
shows. `Accounted`: a published answer has a claim for each question the
readings answer, and names the rest as gaps. The frame is the mapping onto it:

| The contract's | is the frame's |
| --- | --- |
| `readings` | what the world supports in the scopes at hand, computed from the scenario and never from the policy |
| `claims` | what the act rests on |
| `requested` | the questions accepted when the step began |
| `gaps` | the questions handed on unanswered: a test left to run, a refusal, a named unknown |
| `pending`, `published` | the step was asked; the step answered |

The model defines those six by these names, as variables or as operators over its
own state. It does not write the mapping: the verifier holds every passing policy
to the contract, and refuses a model that leaves a name out.

Claim no more than the last step modelled can show. A step that places a file in
a shard claims the placement; that the file ran, and how it ended, is claimed
where the runner is observed.

Give the model a `Policy`. `"contract"` follows row 5; each wrong belief from
row 6 is another policy, and TLC has to refute it, by `Grounded` or `Accounted`
where the contract can say what is wrong. Asking and answering are separate steps, so that what happens in
between has somewhere to happen.

Open the model with a header of at most 15 lines for a reader who knows delivery
and not TLA+: `Part`, `Question`, `Leaves out` and `Held by`, as in
[SelectionLoop](../../../tools/tla-test-plans/evidence/SelectionLoop.tla). `Part`
links to the file whose promises the model keeps, and each law of your own names
its promise, as [the reference](../../references/tla-for-design.md) says. Write a
missing promise before the law, and show it to the owner.
Say what mistake a wrong policy is where its name does not tell that reader.

**Tell the truth from the world, never from the answer.** `readings`,
`requested` and the scope of a question come from the scenario and the history
of what happened. A model that computes any of them from what the policy just
wrote agrees with the policy whatever it does, down to a planner that drops
every file. Write the right answer as a literal table by world.

**Then break the decision, not only the beliefs.** With the good policy in
place, change its step by hand and run TLC on each change: answer nothing, drop
a file, lose the record, act on something nobody asked about, answer from
another scope. Break each operator the step calls the same way. Each change has
to be refuted. One that passes is a hole in the mapping: a table that ranged
over the answer, or an operator the law shares.

When the good policy fails, the frame is missing a row. When a wrong belief
survives, its world is outside the bounds, or `readings` repeats the policy. Add
a law of your own only for what the contract cannot say, such as a budget or an
order, and state beside it why.

## 3. Replay the witness

Export the passing policy's cases and run each on the real command, record or
runner, at the seam that can fail. Assert the outcome, the gaps, and the identity
of the evidence where it has to survive: what the step left undone is half of
what the model proved. Leave out any setup that repairs the failure
before the assertion. The replay fails at that assertion on today's code, or on
a scratch change to the decision when it pins behaviour that is already right.

Give the witness the detail that tells two answers apart: which regions a case
entered, not only that it ran. A replay that finds a defect no listed policy
expresses adds that policy to the model.

The fix is the passing policy, in one place that every caller asks: `yarn variance
ask uses --name <name>` lists who else takes the decision.

A replay is the last refinement, and the only one that is sampled: it shows the
code obeying the model on those paths and no others.
