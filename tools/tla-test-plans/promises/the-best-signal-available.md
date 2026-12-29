# The best signal available answers

Each test is judged against each part of a change by the most precise evidence
there is for the two. Where a coverage record holds the test, the record says
whether it ran that part. Where none does, the import graph says whether it can
reach it. A test runs when any part says so. Evidence missing for one part takes
nothing from what is known about another.

A record speaks for a file only where a run measured it. At a precision that
reads what tests loaded or entered, a part of a measured file that no test
recorded whole at a commit git can read reached concerns none of those tests,
and the import graph adds nothing for them: one can come to run that part only
through a change to other code, and that change is answered for itself. A file
the record holds no row of was never measured, so the record says nothing about
who ran it, and the import graph answers, unless the suite declines relations.
A JSON file is one, and a CommonJS module that Node loaded past the coverage
transform is another, which a test runs all the same.

Because: people are told they [wait less for their
tests](../../../docs/what-to-expect.md#wait-less-for-your-tests) from the first
day. A record is missing at the start, and is partial often after that. Neither
is a reason to stop answering.

Broken when: there is no record, and the whole suite runs. Or a record lacks
one test, and that test runs on every change, or the recorded tests lose their
precision. Or a lockfile nobody can read stands beside an edit, and a test that
ran the edited code is left out. Or a test recorded only in part is skipped. Or
a file the record holds no row of is read as a file nobody ran, and a test that
ran it is skipped. Or, at such a precision, a part of a measured file that no
test recorded whole reached runs such a test because it imports the file. Or
somebody has to ask for the fallback.

Decided in:
[ADR 0106](../../../docs/context/adr/0106-a-doubt-runs-only-what-evidence-reaches-everywhere.md),
[ADR 0062](../../../docs/context/adr/0062-a-skip-list-is-bounded-by-what-the-record-witnessed.md),
for its rule that absence from what tests entered is evidence only for the
tests the record holds whole.

Rests on: [answer what can be answered](answer-what-can-be-answered.md)
