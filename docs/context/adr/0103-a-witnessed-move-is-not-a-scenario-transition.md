# ADR-0103 — a witnessed move is not a scenario transition

**Status:** accepted
**Date:** 2026-12-11
**Relates to:** issue 2274,
[`grow-moves.ts`](../../../packages/sense/src/test-selection/grow-moves.ts),
[`machine.ts`](../../../packages/scenario/src/machine.ts)

## Context

`variance grow` lists the moves a component instance made between two states
in the cases that rendered it: the values it was handed on one render, then on
the next. `@variance-authority/scenario` already folds witnessed paths into a
partial state machine with `foldScenarios`, and a second machine for the same
idea would be a second implementation. So the question is whether the moves
can be folded there.

## Decision

**They are not.** `foldScenarios` folds frames that a harness recorded: each
transition is keyed by an act the harness performed (`click delete`) and lands
on the digest of a semantic snapshot of the page. A move has neither. The story
records what one function was handed, not what the page showed, and it records
no act: the render that moved the instance may follow a click, a timer, a
resolved query or a parent's render, and the story cannot tell which. Folding a
move would mean inventing an act to key it by, and putting a node whose digest
is a component's arguments beside nodes that are pages' snapshots. The machine
would then report divergences between edges that never shared an act, which is
the one answer it exists to give.

The two stay apart: the scenario machine answers what an act did to the page,
and a move answers which states one component was in, one after the other, in
one case.

## Consequences

- The moves stay a list in `grow`, read from the story, with the counts of
  those it could not decide.
- Should a harness later record the act beside a story's renders, a move would
  have its key, and this decision is the one to revisit.
