# A break comes with its revert

When a run of the main branch shows which merge broke it, a pull request that
takes that merge out is opened. Variance never merges it: whoever answers for
the branch does, a person or an agent. When the run does not show it, or a
revert would be wrong, nothing is opened and the reason is said. The search
starts at the first job that fails, while the rest of the run goes on. One
revert is open at a time, because merging it changes what the next run shows.

Because: pull requests run only their own tests, so some breaks land. The cost
of one is the time until somebody finds the merge and undoes it, and everyone
waits for that.

Broken when: a test that sometimes fails takes a sound merge out. Or the last
merge is blamed because it is the last. Or a revert that a person closed is
opened again. Or a second revert is opened while the first is open. Or
the search waits for jobs that cannot change its answer. Or a
search that did not run reads as one that found no merge.

Decided in: [merge fast, revert cheap](../../../.agents/references/positions.md).
How the merge is found is in
[the CLI reference](../../../docs/cli-reference.md#culprit-why-a-run-on-a-branch-went-red).

Rests on: [the main branch stays green](the-main-branch-stays-green.md),
[nobody looked is said](nobody-looked-is-said.md)
