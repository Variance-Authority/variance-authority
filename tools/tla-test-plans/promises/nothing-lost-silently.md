# Nothing is lost silently

When a change can fail a test, the test is run, or it is named, or the changed
file is named. A changed file that nobody can answer for is named, unless every
test runs for it.

Because: a developer can act on a gap they are told about. One they are not told
about looks like a green run.

Broken when: a changed file reaches a test, and the answer mentions neither.

Decided in:
[ADR 0067](../../../docs/context/adr/0067-a-run-list-refuses-where-a-skip-list-degrades.md),
[spec 0044](../../../docs/specs/0044-many-writers-one-record.md),
[spec 0091](../../../docs/specs/0091-a-suite-is-selected-by-a-machine.md), item 5.

Rests on: [skip only on evidence](skip-only-on-evidence.md)
