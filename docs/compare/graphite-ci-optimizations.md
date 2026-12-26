# How to run less CI on stacked pull requests with Graphite

Stacked pull requests are small and easy to review, but each one starts its own
CI run, and so does each automatic rebase. Graphite can skip CI for part of a
stack. This page explains which pull requests it skips, when it never skips, and
how that combines with running fewer tests in the others.

Written in December 2026 from public sources. Graphite and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Which part of the stack runs

You set two things for a repository: how many pull requests at the bottom of a
stack run CI, and whether the top one does too. A step in your workflow asks
Graphite's API and receives "skip" or "do not skip". With the bottom one and the
top selected, a stack of five looks like this:

```text
#5  add the settings page       runs CI   (top)
#4  add the settings form       skipped
#3  add the settings API        skipped
#2  add the settings table      skipped
#1  rename the config module    runs CI   (bottom)
```

The bottom one is next to merge, and the top one contains the code of all five.
A failure that only #3 has can stay unknown until #3 becomes the bottom.

[The documentation](https://graphite.com/docs/stacking-and-ci) lists the cases
that always run: a failed request to the API, a repository where the feature is
off, and a pull request in a merge queue or merging as a stack. It also says
that an organization with fewer than 10 people who stack is unlikely to see a
difference.

## Fewer runs, or smaller runs

Skipping decides **whether** a pull request runs CI. It cannot make the run of
#1 shorter. If the suite takes 30 minutes, the bottom of the stack still waits
30 minutes.

The other method decides **which tests** a run needs. Variance
Authority keeps a record of the code that each test ran, and
leaves out the tests that your diff cannot change:

```bash
npm exec -- variance select --suite unit --since origin/main
```

You can use both: Graphite skips #2 to #4, and selection shortens #1 and #5.

## Selection has less to give at the top

The diff is measured from the commit the record was made at. That is usually a
commit on `main`. For #1 the diff is one small change. For #5 it is all five
changes, so #5 runs every test that any of them needs.

That is the correct result for the top of a stack, which has to prove that the
whole stack works. But it means that the saving is large at the bottom and
smaller with each level. If #1 renames a module that every test imports, no pull
request above it saves much either.

CI also needs [enough Git history](../selecting.md#what-a-ci-checkout-needs) to
compute the diff, and the record of a recent run on `main`.

## Which to set up first

Start with Graphite's setting if your problem is the number of runs: many people
stack, and runners are busy with middle pull requests that nobody will merge
today. It needs one step in the workflow and no knowledge of your tests.

Start with selection if one run is too slow, stacked or not. It takes more work,
because your suite [has to be recorded](../test-level-coverage.md) first.

If your whole suite takes three minutes, use neither. Running everything on each
pull request shows exactly which change broke a test.
