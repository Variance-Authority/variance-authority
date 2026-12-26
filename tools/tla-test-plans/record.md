# The record

Keeps what each test ran, through runs in part, pulls, rebases and pushes, and
reports it.

Keeps:

- [a pull request runs its own tests](promises/a-pull-request-runs-its-own-tests.md)
- [evidence belongs to the text it was made from](promises/evidence-belongs-to-its-text.md)
- [a run speaks only for what it reached](promises/a-run-speaks-only-for-what-it-reached.md)
- [every row names the run it came from](promises/every-row-names-its-run.md)
- [nobody looked is said](promises/nobody-looked-is-said.md)
- [answer what can be answered](promises/answer-what-can-be-answered.md)

Here:

- "a row" is what the record holds of one test: what it entered, and the commit
  where a run last showed it
- "reached" is that the runner started the test and it finished. A test that a
  filter, a crash or a failed sibling kept from running was not reached
- "nobody looked" is that no run has measured the test or the line since the
  code was edited
- what this part does not keep yet is in the gap column of
  [the edges](../../.agents/references/variance-pyramid.md#the-edges)
