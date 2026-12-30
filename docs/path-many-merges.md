# Merge many changes a day

When agents open pull requests faster than people can review them, a full test
run before every merge becomes a queue. This path runs fewer tests before the
merge and every test after it. When one merge breaks your main branch, CI finds
it and normally opens the pull request that reverts it. An agent or a person
then checks the revert and merges it. If main is red now, [start at step
4](#4-when-main-fails-open-the-revert-of-the-merge-that-broke-it).

[Variance Authority](README.md) chooses the tests from a recorded run, and names
the merge that broke the branch by running the failed tests with it and without
it. This page orders the steps and links the page that owns each one.

| Where | What runs | What it can miss |
|---|---|---|
| Pull request | the tests that ran the changed code | a break that needs another merge to appear, and a test that selection left out by mistake |
| Merge queue | the tests the group's changes reach; for one pull request alone, usually only those that new commits on main reach too | a break main already has and has not recorded yet, and a test that selection left out by mistake |
| Main branch | every test | only what your suite does not test, but it finds a break after the merge |

## 1. On the pull request, run the tests the change reaches

The pull request reads the record your main branch published and leaves out each
test file that ran none of the changed code. A test that depends on a file the
record does not show, such as a fixture it reads from disk, can be left out by
mistake. You can compare the choice with your full runs before you let it skip
anything.

[How test selection works](selecting.md) sets it up, and
[What a skipped test promises](selection-safety.md) lists what it cannot see and
[how to try it first](selection-safety.md#try-it-before-it-skips-anything).

## 2. In the merge queue, run the tests both sides reach

A queue that tests two or more pull requests together runs the tests their
changes reach, chosen as in step 1. A queue that tests one pull request at a
time can run fewer. A test that only the pull request reaches passed in the pull
request's own run, and a test that only the new commits on main reach passed on
main. What is usually left is the tests both reach. `--ran-at` names the commit
the pull request passed at, and `variance select` leaves out the rest. More can
run: a changed lockfile or `package.json` on either side runs every test it
reaches, and the section linked below lists the other cases.

**Leave `--ran-at` out while main is red.** The flag skips a test because two runs
passed, the pull request's and main's, and nothing checks that they did. On a red
main one of them failed. Leave it out too while main's run is still going on the
commit the queue builds on. The queue then runs every test the pull request
reaches, as in step 1.

With or without the flag, a test that only main's commits reach is left to
[main's own run](sharing.md#a-suite-your-checkout-has-not-recorded). That
changes once a failed run on main has published its record: the queue then runs
[each test the record holds as
failed](selection-safety.md#what-a-skip-promises), so a group can fail for
main's break until the revert is merged and main passes.

[A pull request in the merge queue](selecting.md#a-pull-request-in-the-merge-queue)

## 3. On the main branch, run every test

This run asks for no selection. It finds the break that the two runs before it
missed, and it publishes the complete record that the next pull requests read.
Let it finish when a newer merge starts another one: a run you cancel finds
nothing and publishes nothing.

[The whole run on main catches what a skip hid](selection-safety.md#the-whole-run-on-main-catches-what-a-skip-hid),
and [publishing](sharing.md#a-suite-with-no-run-report) its record.

## 4. When main fails, open the revert of the merge that broke it

On GitHub Actions, the last step of the failed job runs the failed tests again,
on that commit and on earlier ones back to the last green run. When one merge
broke them, the step normally opens the pull request that reverts it, with the
names of the tests. When the cause is a flaky test, the order of the tests or
the environment, it opens none, and the job's summary says which. The summary
also says when the search could not decide. That failure needs somebody to look
at it.

[Add the step to your workflow](https://github.com/Variance-Authority/action#reverting-a-break),
[every reason it opens no revert](https://github.com/Variance-Authority/action#when-no-revert-is-opened),
and [what each verdict means](cli-reference.md#culprit-why-a-run-on-a-branch-went-red).

At your own checkout, run the failing test once with your [wrapped
runner](test-an-edit.md#wrap-once-then-set-one-variable), so that the record
holds it. Then name the last commit where it passed, and the test:

```bash
npx variance covering --since 63fe485 --cases test/tax.test.ts
```

The answer lists the changed files the test ran, with the merges that changed each:

```text
src/tax.ts
  changed by 43a556fd91c4 Merge reduced-rate: change the tax rate
```

If it lists several merges, run the test at each one, oldest first: the first
that fails is the one to revert. [Asking from a failing
test](cli-reference.md#asking-from-a-failing-test) explains the rest of the
answer.

## 5. Check the revert, merge it, and wait for main to pass

The step never merges the revert. The agent or person who answers it checks that
main still fails for this reason, that nobody is already fixing it, that no
later change uses what the revert removes, and that the revert's own checks ran
the failed tests and passed. After the merge, the next run of main that includes
the revert shows whether the failed tests pass. When the bad merge added the
failed test, the revert removes that test, so check that its job passes instead.
The author's change can then come back, with its fix, as an ordinary pull
request.

[Answer the revert](https://github.com/Variance-Authority/action#answer-the-revert)
links the full steps for an agent, which come with `@variance-authority/cli` in
its `variance-testing` skill.

## What your queue, runner and CI still do

- **Your merge queue** decides how many pull requests it tests together, and
  splits a group that fails.
- **Your test runner or CI** keeps the list of quarantined tests, the flaky ones
  whose failure does not stop a merge.
