# Selection

Decides which tests a change runs, in CI and in the local loop.

Keeps:

- [skip only on evidence](promises/skip-only-on-evidence.md)
- [evidence belongs to the text it was made from](promises/evidence-belongs-to-its-text.md)
- [nothing is lost silently](promises/nothing-lost-silently.md)
- [every run has a reason](promises/every-run-has-a-reason.md)
- [doubt costs what the place can pay](promises/doubt-costs-what-the-place-can-pay.md)

Here:

- "evidence" is the record of what each test ran, the import graph, and the
  files a suite declares it rests on
- "named" is listed in the answer: the test as left out, or the file as one
  nobody can answer for
- "a doubt" is a missing record, a graph out of date, or a lockfile that cannot
  be compared. In CI, a file that a current graph does not hold is named, and
  runs nothing extra
- the local loop runs the nearest tests that cover the change and leaves the
  others to CI, by name

Known gaps:

- a package that only a test runner's config names, as a string, reaches no test
  and is not named
- a file that a test loads by a path it computes, and that nobody declares, is
  not named yet: [the open issue](https://github.com/Variance-Authority/variance-authority/issues/2973)
