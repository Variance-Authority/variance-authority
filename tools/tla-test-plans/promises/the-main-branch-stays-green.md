# The main branch stays green

The main branch runs every test, so it finds what a pull request left out. A
break there is rare, and it is accepted as the price of short pull request runs.
Each one shows something that the suite did not declare, and is a reason to
declare it.

Because: a red main branch stops everyone's work, and a pull request that runs
everything to prevent it [makes everyone
wait](../../../docs/what-to-expect.md#wait-less-for-your-tests).

Broken when: the main branch breaks the same way twice, and the suite's setup did
not change in between. Or a break is answered by running more tests on every pull
request.

Decided in: nowhere yet as a rule. The full run on the main branch is in
[sharing](../../../docs/sharing.md).

Rests on: [nothing is lost silently](nothing-lost-silently.md)
