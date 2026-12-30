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

## Graphite does not make a run shorter

Five runs are now two, but Graphite's answer only decides **whether** a pull
request runs CI, so it does not make the run of #1 shorter. If the suite takes
30 minutes, the bottom of the stack still waits 30 minutes.

To shorten that run, something has to decide **which tests** it needs. Variance
Authority does this from a record of the code that each test ran, and leaves out
the tests that your diff cannot change:

```bash
npm exec -- variance select --suite unit --since origin/main
```

In #5 the command is the same, `origin/main` included. The record comes from
`main`, and `select` finds the branch of #4 by itself, from the pull request's base
branch that GitHub Actions gives it. CI also needs
[enough Git history](../selecting.md#what-a-ci-checkout-needs) to compute the
diff, and the record of a recent run on `main`.

## With both, nothing tests all five together

Selection runs the tests that a pull request's own change needs. #5 merges into
the branch of #4, so its own change is the settings page and nothing below it.
If #1 renames a module that every test imports, #1 runs almost every test, and #5
still runs only its own. The output of #5
[counts the tests it leaves](../selecting.md#stacked-pull-requests) to the pull
requests below.

So the run of the top no longer checks all five, although #5 contains their code.
Keep it on for the change that #5 itself makes, or run only the bottom. And
because Graphite skipped #2 to #4, the tests that only they need have not run at
all. Each of them runs CI when it reaches the bottom of the stack, before it
merges.

To hear about those failures earlier, use selection without Graphite's setting.
All five pull requests then run CI, and each runs only its own tests.

## Which to use

Start with Graphite's setting, and stay with it alone, if your problem is the
number of runs: many people stack, and runners are busy with pull requests like
#2 to #4, which nobody will merge today. It needs one step in the workflow and
no knowledge of your tests.

Start with selection if the run of #1 is already too slow, which can be true
without any stack. All five run CI, each with its own tests, so a failure that
only #3 has is reported on #3. It takes more work, because your suite
[has to be recorded](../test-level-coverage.md) first.

Use both if five short runs are still too many, and a failure in the middle can
wait until that pull request is the bottom one.

If your whole suite takes three minutes, use neither. When all five pull
requests run everything, CI shows exactly which change broke a test, and the
failure that only #3 has is reported on #3.
