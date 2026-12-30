# Selection

Decides which tests a change runs, in CI and in the local loop.

Keeps:

- [a pull request runs its own tests](promises/a-pull-request-runs-its-own-tests.md)
- [the main branch stays green](promises/the-main-branch-stays-green.md)
- [skip only on evidence](promises/skip-only-on-evidence.md)
- [evidence belongs to the text it was made from](promises/evidence-belongs-to-its-text.md)
- [nothing is lost silently](promises/nothing-lost-silently.md)
- [every run has a reason](promises/every-run-has-a-reason.md)
- [the best signal available answers](promises/the-best-signal-available.md)
- [a doubt adds no tests](promises/a-doubt-adds-no-tests.md)
- [the budget bounds the rest](promises/the-budget-bounds-the-rest.md)
- [answer what can be answered](promises/answer-what-can-be-answered.md)

Here:

- "evidence" is the record of what each test ran, the import graph, and the
  files a suite declares it rests on
- "skipped" is not run, with neither the test nor the changed file named: CI
  runs a test that the local loop names
- "named" is listed in the answer: the test as left out, or the file as one
  nobody can answer for
- "a part" of a change is one edited region, one file, or one moved package. Each
  is answered by itself, for each test
- "a doubt" is a part of the change, or a test, that some evidence cannot answer
  for: a missing or incomplete record, a graph out of date, or a lockfile that
  cannot be compared
- "its own change" is what the branch changed since it left the branch it merges
  into, edits not committed yet included. That is the main branch, or in a stack
  the branch of the pull request below. On the main branch it is every commit
  since the record
- "left to the main branch", or to the pull request below, is not run, and
  counted in the output
- a stack whose lower branch is not in the checkout cannot be told apart: its
  commits count as this change's own, and the output says so
- the local loop runs the nearest tests that cover the change and leaves the
  others to CI, by name
- what selection does not keep yet is in the gap column of
  [the edges](../../.agents/references/variance-pyramid.md#the-edges)
