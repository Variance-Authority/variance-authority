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
  from the record it uploaded
- "one revert is open at a time" is that any open revert holds back the next, of
  the same merge or of another. A red run after it is merged or closed asks again.
  Two jobs that ask within the same seconds can each open one, and the second has
  to be closed
- "a revert" is a pull request on a branch GitHub names for one, or titled as one.
  One that brings a change back is not
- "shows which merge" is that `variance culprit` ran the failed tests before and
  after the merge, and they fail only after it
- "a revert would be wrong" is that the merge is itself a revert, that a release
  holds it, that no pull request merged it, or that later work changed the same
  lines
