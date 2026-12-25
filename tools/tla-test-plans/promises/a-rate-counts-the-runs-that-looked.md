# A rate counts the runs that looked

A rate of flakiness is divided by the runs that examined the story and said what
they saw, and by no others.

Because: a run that did not look cannot have seen a disagreement, so counting it
makes a flaky story look steady.

Broken when: a run was asked to look twice and never reached the story, and it
counts as a run in which the story held.

Decided in:
[ADR 0032](../../../docs/context/adr/0032-a-flake-rate-divides-by-the-runs-that-asked.md).

Rests on: [nobody looked is said](nobody-looked-is-said.md)
