# A doubt adds no tests

A doubt runs only the tests that the evidence still reaches. A changed file that
no evidence can place runs nothing and is named, and the rest of the change
selects what it would have selected alone. CI and the local loop give the same
answer.

Because: people are told they [wait less for their
tests](../../../docs/what-to-expect.md#wait-less-for-your-tests) from the first
day, before any run is recorded. A test that such an answer misses fails on the
main branch, which runs without a selection, and that costs less than a full
run on every pull request.

Broken when: one unclear file runs the whole suite, or drops a test that another
part of the change selects.

Decided in:
[ADR 0106](../../../docs/context/adr/0106-a-doubt-runs-only-what-evidence-reaches-everywhere.md).

Rests on: [the best signal available answers](the-best-signal-available.md),
[nothing is lost silently](nothing-lost-silently.md)
