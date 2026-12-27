# How to run less CI on stacked pull requests with Graphite

A settings page split into five stacked pull requests is easy to review, because
each one is small, but each one also starts its own CI run, and so does each
automatic rebase. Graphite can skip CI for part of such a stack. This page
follows one stack of five to show which pull requests Graphite skips, when it
never skips, and how that combines with running fewer tests in the others.

Written in December 2026 from public sources. Graphite and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Which of the five run

Graphite asks you for two settings in a repository: how many pull requests at
the bottom of a stack run CI, and whether the top one does too. A step in your
workflow then asks Graphite's API and receives "skip" or "do not skip". If you
select the bottom one and the top, the settings page looks like this:

```text
#5  add the settings page       runs CI   (top)
#4  add the settings form       skipped
#3  add the settings API        skipped
#2  add the settings table      skipped
#1  rename the config module    runs CI   (bottom)
```

These two are useful for different reasons: #1 is next to merge, and #5 contains
the code of all five. What you give up is in the middle, where a failure that
only #3 has can stay unknown until #3 becomes the bottom.

Some pull requests run CI wherever they are in the stack.
[The documentation](https://graphite.com/docs/stacking-and-ci) lists the cases:
a failed request to the API, a repository where the feature is off, and a pull
request in a merge queue or merging as a stack. It also says that an
organization with fewer than 10 people who stack is unlikely to see a
difference.

## The run of #1 is as long as before

Five runs are now two, but Graphite's answer only decides **whether** a pull
request runs CI, so it does not make the run of #1 shorter. If the suite takes
30 minutes, the bottom of the stack still waits 30 minutes.

To shorten that run, something has to decide **which tests** it needs. Variance
Authority does this from a record of the code that each test ran, and leaves out
the tests that your diff cannot change:

```bash
npm exec -- variance select --suite unit --since origin/main
```

The two methods answer different questions, so you can use both: Graphite skips
#2 to #4, and selection shortens #1 and #5.

## Why #5 saves less than #1

Selection does not shorten those two runs equally, because the diff is measured
from the commit the record was made at, and that is usually a commit on `main`.
For #1 the diff is one small change. For #5 it is all five changes, so #5 runs
every test that any of them needs.

That is the correct result for the top of a stack, which has to prove that the
whole stack works, but it means that the saving is large at the bottom and
smaller with each level. The bottom can also take the saving away from the rest:
if #1 renames a module that every test imports, no pull request above it saves
much either.

For either run, CI also needs
[enough Git history](../selecting.md#what-a-ci-checkout-needs) to compute the
diff, and the record of a recent run on `main`.

## Which to set up first

Start with Graphite's setting, and stay with it alone, if your problem is the
number of runs: many people stack, and runners are busy with pull requests like
#2 to #4, which nobody will merge today. It needs one step in the workflow and
no knowledge of your tests.

Start with selection if the run of #1 is already too slow, which can be true
without any stack. It takes more work, because your suite
[has to be recorded](../test-level-coverage.md) first.

If your whole suite takes three minutes, use neither. When all five pull
requests run everything, CI shows exactly which change broke a test, and the
failure that only #3 has is reported on #3.
