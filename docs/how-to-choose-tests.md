# Choose tests for an edit

Use a named suite and its saved test record to preview which files an edit
selects, then run each leg the selection leaves for later. You need an edited
checkout and a compatible record from before the edit. If you have not recorded
one, [set up your runner and record the suite](test-an-edit.md#wrap-once-then-set-one-variable)
before making the edit.

## Preview the selection

Read the suite name from the root `variance.config.json` and pass it to
`--suite`. The record keeps the last completed commit for each test file, so
files in one run can have different baselines. The [runner setup](test-an-edit.md#wrap-once-then-set-one-variable)
explains how each test's starting point changes.

Preview the selection without running tests. This recorded example edits `src/pricing/apply-discount.ts` and asks for the first two import hops:

```bash
npm exec -- variance select --suite unit --at-distance 0-1
```

The command writes skipped paths to stdout and explains the choice on stderr. In the example, stdout is:

```text
src/checkout/apply-coupon.test.ts
src/checkout/cart.test.ts
src/receipt/receipt.test.ts
```

The relevant stderr is:

```text
skipping 3 test files: 1 of 1 recorded whole covered no changed line, and 2 are outside `--at-distance 0-1`; a test file this record does not hold runs when it imports a changed file.
the change entered 3 test files: 1 at 1 hop, and 2 at 2 hops.
2 selected test files are left for a later leg: the same command with `--at-distance 2-` runs them.
```

The skip list is for this leg. The one file whose record covered no changed line stays out for this edit; the two files outside the near range are still selected and run in the `2-` leg. A path missing from the list runs in the current leg. A test file the record does not hold is on the list unless it imports a changed file. The complete explanation also names files read as changed function bodies or values, and whether the suite declares setup files that must run before reach.


## Run and widen the checks

The preview chooses files; it does not run them. With Vitest already wrapped
for selection, run the near leg, read its result, then run the remaining leg:

```bash
VARIANCE_AUTHORITY_SINCE= VARIANCE_AUTHORITY_AT_DISTANCE=0-1 npx vitest run
VARIANCE_AUTHORITY_SINCE= VARIANCE_AUTHORITY_AT_DISTANCE=2- npx vitest run
```

The two ranges divide the selected files in this example. If the runner reports
`selected none`, no test ran in that leg. That says no test there failed because
none ran; it does not show the change is correct. A selected test file that no
hop count could be measured for runs in the end leg.

The technical reference explains [how suite precision chooses evidence](selecting.md#how-precisely-a-suite-selects),
[when selection widens](selecting.md#where-selection-widens), and
[what the record does not show](selecting.md#what-the-record-does-not-show).

## Before the first recorded run

You do not need a record to start. Without one, the same command answers from the [source index](source-index.md), which it builds if there is none. It selects the test files that import a changed file, directly or through other files, not tests proven to have executed it:

```bash
npm exec -- variance select --suite unit
```

For the example edit, stdout was:

```text
src/checkout/cart.test.ts
```

The relevant stderr was:

```text
no execution journal at <cache>/test-selection/<repository>/suites/unit/coverage.bin, so imports chose: the test files that import the changed files, by the source index, 3 of 4 test files
1 test file is left, and keeps its stand: src/checkout/cart.test.ts
```

This answer does not show which case entered the changed code. A run that asks for no selection runs every test file and [makes the record](test-an-edit.md#wrap-once-then-set-one-variable), and later selections read it. [What a skipped test promises](selection-safety.md#before-the-first-recorded-run) lists what this answer can miss.
