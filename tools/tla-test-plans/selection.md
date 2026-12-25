# Selection

Decides which tests a change runs, in CI and in the local loop.

Keeps:

- [skip only on evidence](promises/skip-only-on-evidence.md)
- [evidence belongs to the text it was made from](promises/evidence-belongs-to-its-text.md)
- [nothing is lost silently](promises/nothing-lost-silently.md)
- [every run has a reason](promises/every-run-has-a-reason.md)
- [doubt costs what the place can pay](promises/doubt-costs-what-the-place-can-pay.md)
- [the budget bounds the rest](promises/the-budget-bounds-the-rest.md)
- [answer what can be answered](promises/answer-what-can-be-answered.md)

Here:

- "evidence" is the record of what each test ran, the import graph, and the
  files a suite declares it rests on
- "skipped" is not run, with neither the test nor the changed file named: CI
  runs a test that the local loop names
- "named" is listed in the answer: the test as left out, or the file as one
  nobody can answer for
- "a doubt" is a missing or incomplete record, a graph out of date, or a
  lockfile that cannot be compared. In CI, a file that a current graph does not
  hold is named, and runs nothing extra
- the local loop runs the nearest tests that cover the change and leaves the
  others to CI, by name
- what selection does not keep yet is in the gap column of
  [the edges](../../.agents/references/variance-pyramid.md#the-edges)
