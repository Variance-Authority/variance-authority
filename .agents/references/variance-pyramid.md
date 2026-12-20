# The Variance pyramid

Variance helps people and agents understand a software change and decide what
to check next. A definite answer keeps the subject, scope and outcome its
evidence supports. An unread part of a change remains visible as a gap. This
applies to a source relationship, a case that ran, and a visual comparison.
[First principles](../../docs/first-principles.md) ·
[Why Variance answers can differ](../../docs/evidence-field.md)

| Level | What it owns |
| --- | --- |
| Product promises | What a person can rely on when making a decision about a change. |
| Composed contracts | What each participant can observe, what it guarantees, and what it hands to the next participant. |
| Executions | Named cases, observed outcomes and recordings from real entry points. |

Refine a promise by mapping concrete state and actions to what the upper
contract can see. An internal step can leave that projection unchanged. Compose
peers by checking the scope and identity of the evidence they exchange. A
source import is evidence of a declared relationship. A case recording is
evidence of execution. A visual reading of one band supports a verdict for
that band. Each answer carries what its reader actually observed.

## Grow a test from a recorded decision

Start with a decision the adopter cares about. In the
[documented admission example](../../docs/own-fewer-tests.md#turn-a-reported-bug-into-a-regression-test),
a zero cut and a cheap option must both hold. An existing case supplies both,
so it can reach the decision and pass even if the `&&` is accidentally an `||`.
The product-level obligation is that the reach reading supports inspection of
that case. Evidence that the case checks this outcome requires a discriminating
input and a check of the outcome.

The [test-growth plan](../../tools/tla-test-plans/test-growth.json) starts from
that obligation. `EvidenceClaims` requires every definite claim to have a
matching observation. `TestGrowth` projects its named reach and runner
outcomes into that rule. TLC checks the refinement and rejects the policy that
grades a reached case as having caught a break it never saw, and the policy
that reuses a reach claim for different code. It finds the two inputs
that distinguish the wrong operator in the bounded example.

The [replay](../../packages/cli/src/commands/test-growth.integration.test.ts)
uses the actual Vitest recording seam, `variance covering` and `variance grow`.
It checks that the original case appears in the record and survives the wrong
operator. It adds both model-derived cases to the same suite, requires each
assertion to fail on that operator, and verifies that the restored implementation passes
and records all three cases. This gives test growth a reason to add a case even
when the same decision already has a recorded visit.

Explore only the states that vary the decision. Read the model result as a
bounded result and the replay as evidence for those executions. Keep the
contract at file or describe scope, and use the shared plan declaration to
verify it outside the test runner. [TLA+ for design](tla-for-design.md)
