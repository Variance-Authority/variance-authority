# Explain variance

Something moved, and the report you are reading names a region but not a
reason. Which page helps depends on the kind of explanation that is missing: a
component name, the input that changed, a second reading that disagrees with
the first, or a declaration that the region was never the subject. Each row
below names one and the page that produces it.

A **subject** is one named UI state you asked for and can ask for again,
identified by a stable id like `story:checkout--empty`. Every question here is
asked about one.

## Start from the report

From the project with the saved CLI report, run `npm exec -- variance ask summary`.
Choose an observed id and [ask about that subject](#ask-the-report-from-a-shell).
Where attribution is available, `variance ask describe` can distinguish
changes to a component's own inputs from collateral movement of its box.
It can also locate a region in the page and name a source line. In the
[visual-review example](../examples/visual-review-case/README.md), a notice
inserted above three cards pushes the plan names and prices down, and the
report labels them collateral beside the causes (an excerpt):

```text
  cause      Notice — added
  collateral PlanName — geometry
  collateral Price — geometry
```

For a collateral component, start from the causes the report names, as
[Review a visual change](path-visual-review.md#a-shift-is-told-from-a-change)
does for the whole report. The label says only that the component's own
box is all that moved, not which cause moved it; when no cause accounts
for the move, the table below is for it, as for any region the report leaves
unexplained.

## Ask what kind of explanation is missing

| Question | Route |
| --- | --- |
| Which component and source line own a changed region? | [Attribute the change](attribution.md) |
| What differs between A and B — a revision, a moment, a variant, an experiment arm? | [Compare A with B](a-b-testing.md) |
| Where did two readings of the same page start to differ? | [Find where they part](parting.md) |
| Did the subject disagree with itself, and who can remove the cause? | [Classify a flake](flakiness.md) |
| Could the page still have been moving when it was captured? | [Hold the page still](stabilization.md) |
| Did one edit change forty subjects that share a component? | [Compose repeated evidence](composition.md) |
| Is this subject a deliberate variant of another — a flag, a scheme, a breakpoint? | [Declare a variation](variations.md) |
| Which kinds of change should this subject assert on at all? | [Set sensitivity](sensitivity.md) |
| Which region is deliberately outside the decision — a clock, an embed? | [Declare an ignore](ignores.md) |

The rows are not steps and none is a prerequisite for another. A region already
attributed to a component needs no flake analysis, and a variation can explain a
difference without authorizing it.

## Ask the report from a shell

A completed run writes a report, and the CLI answers these questions from it
without an MCP client or a browser:

```bash
npm exec -- variance ask summary
npm exec -- variance ask changes --component Toggle
npm exec -- variance ask describe --subject story:checkout--empty
npm exec -- variance ask explain-verdict --subject story:checkout--empty
```

Replace the example component and subject with ones from your report.
Check the summary for missing observations before interpreting a result.
The questions inspect the evidence without changing the verdict.
[Asking from the command line](agent-cli.md) covers the full set of questions.

## What an explanation does not do

An explanation does not approve anything. Nothing accepts a baseline on your
behalf, so a cause you understand still goes to review as a change to accept or
reject.

Two answers are not code problems at all, and `explain-verdict` prints
that before you go looking for an edit:

- `new` means no baseline has been approved for that subject yet.
- a `changed` whose reason opens with a moved identity means another browser,
  platform, scale factor or font stack painted the baseline, a different tool
  declared as its painter made one of the two images, or an older recipe
  of variance-authority did. The reason names which. When only the recipe moved
  and the document is the one the baseline was painted from, the new image is a
  re-baseline.

Where the evidence for a hop is missing — no component name on an element, no
second reading to part against — the answer stops at the last hop it could
complete and names the one it could not.
