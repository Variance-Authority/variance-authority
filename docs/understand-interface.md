# Understand an interface

Choose among three readings of a live interface. Playwright can measure
layout relationships. An instrumented test can record the actions it took.
A mounted React tree can identify the components that rendered a node.
You can use each reading independently without a stored image.

A **subject** is one named UI state you asked for and can ask for again,
identified by a stable id you choose such as `story:checkout--empty`. Each
reading below takes one subject and hands back data you assert on.

## Pick the reading that answers your question

| Your question | What it hands back | Where to go |
| --- | --- | --- |
| Do the rendered gaps, alignments and weights still separate the things my structure says are separate? | A graph of the rendered boxes, the relationships between them — gap, alignment, shared baseline, relative visual weight, repetition — and the places where a distinction the structure implies is not present in the pixels | [Inspect presentation relationships](presentation.md) |
| Which elements did the test operate, and who rendered them? | The adapter's recorded queries and events, with a React owner where available | [Follow the test's eyes](eyes.md) |
| Which component owns this element, and does the capture follow the component tree or the DOM? | Component [provenance](attribution.md) and ownership, plus the content a component renders elsewhere in the document through `createPortal` | [Keep framework evidence](framework.md) |

## One finding, in full

Point presentation evidence at a list of six repeated records where the gap
between records is 4px and the gap inside each record is also 4px. It returns a
finding named `SPACING_RELATION_COLLISION`, the element that arranges those
records, and the numbers behind the call: `betweenGapMedianPx: 4`,
`withinGapMedianPx: 4`, `ratio: 1`. The two median gaps are identical.
You can assert on that ratio. Whether readers group the records as intended
is a separate question for a usability check.

If [Eyes](eyes.md) records actions on the order form alone, check which
other tests cover the navigation bar. A missing journal entry cannot rule
out other interactions or assertions. If a modal appears outside its
parent's DOM subtree, check whether the capture included the portal
before interpreting an unchanged reading.

## What these readings will not do for you

They return measurements, not verdicts. Nothing here decides that a design is
good, picks a spacing value, or fails your build on its own; you assert on the
numbers, and the decision stays with whoever knows what the product is for.

A reading the page cannot supply comes back absent rather than as a guess: a
page with no React tree gives no wiring digest instead of a digest of
emptiness. If the distinction you need is missing from all three readings, the
subject you captured does not contain it yet — capture the state that does, and
read that one.
