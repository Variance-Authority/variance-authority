# Every run has a reason

A test runs because evidence says the change under test concerns it, because
its last run does not stand, because a file that was declared to concern it
changed, or because of a doubt that the place pays for.

Because: people are told they [wait less for their
tests](../../../docs/what-to-expect.md#wait-less-for-your-tests), and a selection
that runs more than it can explain grows until it runs everything.

Broken when: one function is edited, and a test that never enters it runs with
no other reason.

Decided in:
[ADR 0062](../../../docs/context/adr/0062-a-skip-list-is-bounded-by-what-the-record-witnessed.md),
[spec 0091](../../../docs/specs/0091-a-suite-is-selected-by-a-machine.md), item 6.

Rests on: [doubt costs what the place can pay](doubt-costs-what-the-place-can-pay.md)
