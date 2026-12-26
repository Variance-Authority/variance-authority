# The best signal available answers

Each test is judged by the most precise evidence there is for it. Where a
coverage record holds the test, the record says which code it ran. Where none
does, the import graph says which files it can reach. A gap is filled for the
tests it touches, and the others keep the precise answer.

Because: people are told they [wait less for their
tests](../../../docs/what-to-expect.md#wait-less-for-your-tests) from the first
day. A record is missing at the start, and is partial often after that. Neither
is a reason to stop answering.

Broken when: there is no record, and the whole suite runs. Or a record lacks
one test, and that test runs on every change, or the recorded tests lose their
precision. Or somebody has to ask for the fallback.

Decided in:
[ADR 0106](../../../docs/context/adr/0106-a-doubt-runs-only-what-evidence-reaches-everywhere.md).

Rests on: [answer what can be answered](answer-what-can-be-answered.md)
