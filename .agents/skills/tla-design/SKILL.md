---
name: tla-design
description: Use bounded TLA+ models to reason about Variance Authority lifecycles, derive regression scenarios from test stories, and check a model against recorded execution. Use for changed test selection, merge queues, carry, shard folding, or another ordered process with evidence that crosses steps.
---

# TLA+ design

Read [TLA+ for design](../../references/tla-for-design.md) for the repository
workflow, toolchain, and executable examples.

1. Choose one consequential decision that the recorded cases leave in doubt.
   Write the observable law and pick a recorded story or minimal scenario that
   establishes the starting evidence. Include the commit and granularity of the observation
   when a later step can reuse it.
2. Map each action to the production entry point and the point at which its
   result becomes visible. Record the finite bounds. Derive the expected outcome from the
   contract independently of the model's decision predicate. Include a realistic
   fault, such as checking only the latest commit or using an exclusion list for
   an admission budget. Require TLC to refute the fault. Export the corresponding
   scenario from the passing policy for replay.
3. Replay the witness against the real command, record or runner at the seam
   that can fail. Assert both the outcome and the evidence identity where it
   matters. Omit setup that repairs the failure before the assertion. Show it
   failing on the old production code or a focused scratch change to the
   decision, and show it passing on the intended code.
4. Use the existing declaration, locked checker and direct replay runner. Keep
   model verification outside the test runtime. The test consumes concrete
   fixture inputs and checks the implementation. Keep runtime evidence and
   Grow grades tied to actual test execution. Keep the checked revision and the
   failing assertion with the review. When a replay drifts, consult the
   requirement before changing its expected result.

Review what each layer can establish. A recorded path proves it occurred once.
A bounded model can find a new path or rule one out within its declared domain.
A real replay shows whether production code obeys the contract on that path.
