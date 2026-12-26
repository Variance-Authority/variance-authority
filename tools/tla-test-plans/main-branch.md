# The main branch after a break

Takes a red run of the main branch, finds the merge that caused it, and opens the
pull request that takes the merge out.

Keeps:

- [a break comes with its revert](promises/a-break-comes-with-its-revert.md)
- [nobody looked is said](promises/nobody-looked-is-said.md)
- [answer what can be answered](promises/answer-what-can-be-answered.md)

Here:

- "a break" is every run of one workflow on the main branch from the first that
  failed to the next that passed. Merges keep landing in it, and each of their
  runs is red too
- "the first job that fails" is every job on its own: it answers the tests it ran,
  from the record it uploaded. Two jobs that name one merge open one pull request
- "shows which merge" is that `variance culprit` ran the failed tests before and
  after the merge, and they fail only after it
- "a revert would be wrong" is that the merge is itself a revert, that a release
  holds it, or that later work changed the same lines
