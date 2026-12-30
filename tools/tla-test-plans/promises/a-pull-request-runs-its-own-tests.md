# A pull request runs its own tests

A pull request runs the tests that its own change concerns. A test that only
commits already on the branch it merges into concern is left to that branch, and
the output counts it. That branch is usually the main one. In a stack it is
another pull request's, whose own run has the test.

Because: people are told they [wait less for their
tests](../../../docs/what-to-expect.md#wait-less-for-your-tests). A suite split
over parallel jobs is paid for once per job, so a test that is not about the
change costs money as well as time.

Broken when: a pull request edits one page of documentation, and it runs a test
because of a commit that somebody else merged yesterday. Or a pull request is the
third of a stack, and it runs the tests of the two below it.

Decided in:
[ADR 0062](../../../docs/context/adr/0062-a-skip-list-is-bounded-by-what-the-record-witnessed.md).

Rests on: [the main branch stays green](the-main-branch-stays-green.md)
