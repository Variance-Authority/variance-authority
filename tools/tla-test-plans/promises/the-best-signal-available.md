# The best signal available answers

Each test is judged against each part of a change by the most precise evidence
there is for the two. Where a coverage record holds the test, the record says
whether it ran that part. Where none does, the import graph says whether it can
reach it. A test runs when any part says so. Evidence missing for one part takes
nothing from what is known about another.

Because: people are told they [wait less for their
tests](../../../docs/what-to-expect.md#wait-less-for-your-tests) from the first
day. A record is missing at the start, and is partial often after that. Neither
is a reason to stop answering.

Broken when: there is no record, and the whole suite runs. Or a record lacks
one test, and that test runs on every change, or the recorded tests lose their
precision. Or a lockfile nobody can read stands beside an edit, and a test that
ran the edited code is left out. Or a test recorded only in part is skipped. Or
somebody has to ask for the fallback.

Decided in:
[ADR 0106](../../../docs/context/adr/0106-a-doubt-runs-only-what-evidence-reaches-everywhere.md).

Rests on: [answer what can be answered](answer-what-can-be-answered.md)
