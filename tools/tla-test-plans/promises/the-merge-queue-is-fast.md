# The merge queue is fast

The merge queue takes a pull request's own passing run as an answer. It runs
again only the tests that both the pull request and the main branch reached since
that run, and the ones that no run answers for.

Because: every merge waits for the queue, so a minute there is a minute for
everyone behind it.

Broken when: a pull request passed, the main branch moved in other code, and the
queue runs the pull request's tests a second time.

Decided in:
[spec 0091](../../../docs/specs/0091-a-suite-is-selected-by-a-machine.md).

Rests on: [a pull request runs its own tests](a-pull-request-runs-its-own-tests.md)
