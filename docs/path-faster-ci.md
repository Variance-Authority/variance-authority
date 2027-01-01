# Make CI faster

A suite that takes too long in CI gets faster in four steps, and each one
builds on the one before: split it across jobs by time, run only the tests a
change reached, and let each next push run only what it changed. The fourth
step brings the same selection to the loop you or your coding agent run on your
own machine after every edit, so less is left for CI to catch. All four start
from the record your main branch's runs publish, so wiring the first step
prepares the rest. A fresh checkout can also reuse a completed suite record
before its first run. [Reuse a suite record](#reuse-a-suite-record-from-a-fresh-checkout).

[Variance Authority](README.md) keeps that record on the suite you already run.
This page orders the steps and links the page that owns each one; read a step's
page when you reach it.

To have a coding agent measure your CI first and propose which step to start
with, [give it this prompt](agent-faster-ci.md).

## 1. Split the suite across CI jobs by time

`--shard k/n` normally deals out test files by count, so one shard gets the slow
ones and the run waits for it. Wrap the Vitest, Jest or Playwright config with
`withTestSelection` and each shard takes whole files by how long they took on
the last recorded run, so the shards finish close together. No test is skipped
yet: this step only removes the wait for the slowest shard.

The wrap is also what records: every wrapped run writes the record, and your
mainline publishes its shards' records to the share that every later run reads.

[Split a suite across CI jobs](sharding.md), [the share](sharing.md) for
where main's record is kept, and [where each checkout's
record comes from](record-lifecycle.md) for how old it is on every machine.

## 2. Run only the tests a change reached

A pull request then reads the record main saved and leaves out every test file
that ran none of the changed code. The selection reads which lines each test
covered, not which files import which, so a one-line edit to a shared module
runs the few tests that executed the changed code. Where main has saved no
record, the test files that import a changed file run, and the output says so.

[Coverage-based test selection](coverage-test-selection.md) says why this
selects less than an import graph. [How test selection works](selecting.md)
sets it up in CI, and [What a skipped test promises](selection-safety.md) says
exactly when a test is left out. [Add the
job](review-coverage.md#add-the-job) shows the whole GitHub Actions workflow, for
Vitest, Jest, Rstest and Playwright. It keeps main's record in the runner cache; [Choose by
your situation](record-lifecycle.md#choose-by-your-situation) says when to use a
share instead.

To see what it would leave out of your own pull requests while the whole suite
still runs, [try it before it skips anything](selection-safety.md#try-it-before-it-skips-anything).
The trial needs the whole suite in one job, so run it before you split the suite,
or in a job of its own that is not split.

## 3. Let the next push run only what it changed

Each push to a pull request lands on a fresh CI machine, so measured from main's
record it reruns the whole change, and a one-line fix costs as much as the push
before it. Run `variance carry keep` after the tests, red or green, and the
pull request's cache saves the record that push wrote. Run `variance carry take`
before the tests on the next push, and it lays that record over main's, so the
push runs what changed since the last one and every test file that one did not
finish green.

[A pull request's next push](selecting.md#a-pull-requests-next-push)

## 4. Give the edit loop the same answer

The same selection runs on your machine, after every edit, with no script of
ours in between: put `VARIANCE_AUTHORITY_SINCE=` in front of the runner you
already call. Add `VARIANCE_AUTHORITY_AT_DISTANCE=0-1` to keep the tests within
one import of the change, and you or your coding agent read a verdict in about a
second, while the edit is still fresh. Before you hand the change over, the
same page says how to run the tests further from it.

[Run the tests an edit needs](test-an-edit.md) and its
[loop an agent runs after each edit](test-an-edit.md#the-loop-an-agent-runs-after-each-edit).
[Measure test distance](distance.md) says how the order is counted.

## Reuse a suite record from a fresh checkout

A fresh checkout with no local record for a suite can read the mainline's
published [execution record](execution-record.md#one-record-for-each-suite)
from a [share](sharing.md#what-a-share-stores). This lets
[`variance select`](selecting.md) compare a change with tests the suite already
ran, without running that suite first in this checkout. Use the same suite name
in the config and the command:

```json
{
  "suites": {
    "unit": { "kind": "unit", "carry": "share" }
  },
  "share": { "kind": "git" }
}
```

### Publish a complete mainline run

Run the complete suite through its recording integration on the mainline and
upload its record as a CI artifact. In a separate publish job at the same
commit, download the records to `$RUNNER_TEMP/records` and ask the runner for
the complete list of test files. For Vitest, the [suite-only GitHub Actions
flow](sharing.md#a-suite-with-no-run-report) publishes it with:

```bash
npx vitest list --filesOnly > "$RUNNER_TEMP/collected.txt"
npm exec -- variance share --publish "$RUNNER_TEMP/records" --collected "$RUNNER_TEMP/collected.txt"
```

The publish job needs write access to the Git share. This publication step
refuses an incomplete run. The [publishing guide](sharing.md#publishing)
explains the job permissions and how records from shards are combined.

### Confirm the record from a fresh checkout

In a fresh clone with the config above, ask the Git share for the named suite:

```bash
npm exec -- variance share --suite unit
```

The answer names the mainline and commit it found. With no local `unit` record,
`variance select` can read that published record; it reports which record it
used.

### Select against a compatible base

Give selection the suite name and the mainline ref:

```bash
npm exec -- variance select --suite unit --since origin/main
```

The checkout needs enough Git history to find the merge base and compare the
record's commit with it. In GitHub Actions, use `fetch-depth: 0` and
`filter: tree:0`, as [the CI checkout guide](selecting.md#what-a-ci-checkout-needs)
shows. When the record is behind the merge base, `select` leaves the tests only
the mainline's commits reach to the mainline, and says how many. In a
[stack](selecting.md#stacked-pull-requests) it leaves the tests of the pull
requests below to them in the same way. When the record
is past the merge base, the mainline commits between them count as changes too:
rebase or merge the branch to measure only its own. The selector prints the
`record of "unit":` line that says what it read.

### Keep the record current

Publish a complete suite run from the mainline after it advances. A branch's
record is not used as the mainline baseline. When your checkout merges or
rebases the mainline, it can read the newer record at that base; until then, a
record from a commit your checkout does not contain cannot replace the one it
started from. See the [fallback rules](sharing.md#a-suite-your-checkout-has-not-recorded).

## What it measured on real suites

Measured in test file runs, selection ran [57% fewer on Zod](selection-zod.md), a package
whose tests nearly all reach its code through one barrel, and
[78% fewer than Nx on TanStack Query](selection-tanstack-query.md), a
27-package monorepo.
