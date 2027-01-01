# What StrykerJS incremental mode reuses, and when to run without it

StrykerJS changes your code in small ways, called mutants, and checks that a
test fails for each one. Incremental mode keeps the earlier results and tests
only the mutants whose answer could have changed. Suppose a pull request edits a
function in `src/price.ts` and also its test, `src/price.test.js`. This page
follows that change to see which mutants run again, which changes Stryker does
not detect, and what you can check first when even an incremental run is too
slow.

Written in December 2026 from public sources. StrykerJS and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Which mutants the price change runs again

Incremental mode is one flag:

```bash
npx stryker run --incremental
```

With it, [Stryker reads the last
report](https://stryker-mutator.io/docs/stryker-js/incremental/), by default
`reports/stryker-incremental.json`, and compares your source and test files with
the ones in it. An old result is good enough to reuse in two cases:

- **The mutant was killed**, and the test that killed it still exists and did
  not change. One failing test is enough proof, so other tests do not matter.
- **The mutant was not killed**, no new test covers it, and none of its tests
  changed. The same tests would miss it again.

Every other mutant runs. For the price change, the edit to the function means
that this function's mutants are tested again. The edit to the test adds the
mutants that this test had killed, and the surviving mutants that it covers.

To know [which tests cover which
mutant](https://stryker-mutator.io/docs/stryker-js/configuration/), Stryker
needs the normal test run at the start, so that run always happens.

There is one kind of mutant for which this knowledge is missing. If
`src/price.ts` had a constant at the top of the file, its code would run once,
when the module loads, and a mutant in it is called a **static mutant**. Stryker
has no coverage for static mutants, so it does not detect that their tests
changed, and an old result can stay.

## When the files look the same and the result may not be

A static mutant is not the only place where an old result can stay, because the
comparison covers the mutated files and the test files. These changes are
outside it, even if the tests of `src/price.ts` depend on them:

- a new version of a dependency;
- an environment variable;
- a snapshot file;
- a helper or a configuration file that is neither mutated nor a test.

How precisely it sees a change in a test depends on the runner. Jest, Vitest and
CucumberJS report where each test is. With Mocha and Tap, Stryker sees only that
the test file changed. With Karma and Jasmine it sees only the names of
tests, so an edit inside an existing test goes unnoticed, and with the command
runner it sees no change in the tests at all.

So run once with `--force` after a change from the list above, after you edit a
test for a static mutant, and after an edit to a test that your runner does not
report. You can combine it with `--mutate` to limit the work to the lines you
care about, for example `--force --mutate src/price.ts:20-45`. A complete run
every week or before a release corrects the rest.

## What you can ask before any mutant runs

All of this work answers one question, and mutation testing answers it very
well: would my tests notice a fault here? When the run is too slow for the pull
request, it helps that two cheaper questions come before that one.

| Question | Answered by |
|---|---|
| Did any test run the code I changed? | A coverage record |
| Do the old tests still pass on the new code? | The tests from before the change |
| Would a test notice a fault in it? | Mutants |

Variance Authority answers the first two.

The first is worth asking because a mutant in code that no test ran cannot be
killed. If the new lines in `src/price.ts` are such code, the test has to be
written first. Variance Authority finds them in its record of [the functions and
branches each test ran](../execution-record.md), and `variance review
--fail-on-uncovered` [exits with
1](../compare-coverage.md#what-it-does-not-replace) when there are any.

The second matters here because the pull request edits the code and its test
together, and that can hide a change of behaviour. [Janus](../janus.md) runs the
test file from the main branch on your new code:

```bash
variance janus --since origin/main --file src/price.test.js -- node --test src/price.test.js
```

A failure means that behaviour changed, and you decide whether that was the
intention.

Neither answer replaces a mutant. [A test can run a line and check nothing about
it](../own-fewer-tests.md#earned-and-accidental-coverage), and only a planted
fault shows that.

## When Stryker alone is enough

If you maintain a small library and a full Stryker run fits in your CI time, you
do not need the two earlier questions. Stryker reports uncovered mutants as
`NoCoverage` itself, and its result is the stronger one. Finding untested code
separately costs a recorded test run and [some
setup](../test-an-edit.md#wrap-once-then-set-one-variable), so it is worth
adding when the record also shortens your test runs.

## The price change, in order

When the full run does not fit, this order saves time on the pull request:

1. Find the changed code in `src/price.ts` that no test ran, and test it.
2. Run the old `src/price.test.js` on the new code, because the pull request
   edits that test. Without such an edit, skip this step.
3. Run Stryker with `--incremental` on what remains.

By the third step you know that tests run the new price code, and whether it
still does what the old test expected. A mutant that survives there says
something more exact: a test ran this code and did not notice the fault.
