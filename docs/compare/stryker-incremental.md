# What StrykerJS incremental mode reuses, and when to run without it

StrykerJS changes your code in small ways, called mutants, and checks that a test
fails for each one. Incremental mode keeps the earlier results and tests only the
mutants whose answer could have changed. This page explains that decision, the
changes it does not detect, and how to check a pull request when even an
incremental run is too slow.

Written in December 2026 from public sources. StrykerJS and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Two rules decide each mutant

Start it with one flag:

```bash
npx stryker run --incremental
```

[Stryker reads the last
report](https://stryker-mutator.io/docs/stryker-js/incremental/), by default
`reports/stryker-incremental.json`, and compares your source and test files with
the ones in it. It reuses a result in two cases:

- **The mutant was killed**, and the test that killed it still exists and did
  not change. One failing test is enough proof, so other tests do not matter.
- **The mutant was not killed**, no new test covers it, and none of its tests
  changed. The same tests would miss it again.

Every other mutant runs. An edit to a function therefore tests that function's
mutants again, and an edit to one test runs the mutants that this test had
killed, and the surviving mutants that it covers.

**Static mutants** are the exception. Their code runs once, when the module
loads, such as a constant at the top of a file. Stryker has no coverage for them,
so it does not detect that their tests changed, and an old result can stay.

The normal test run at the start always happens. Stryker needs it to know [which
tests cover which
mutant](https://stryker-mutator.io/docs/stryker-js/configuration/).

## What it does not see

Stryker compares the mutated files and the test files. These changes are outside
that:

- a new version of a dependency;
- an environment variable;
- a snapshot file;
- a helper or a configuration file that is neither mutated nor a test.

The runner matters too. Jest, Vitest and CucumberJS report where each test is.
With Mocha and Tap, Stryker sees only that the test file changed. With Karma and
Jasmine it sees only the names of tests.

After such a change, or after you edit a test for a static mutant, run once with
`--force`. Combine it with `--mutate` to limit
the work, for example `--force --mutate src/price.ts:20-45`. A complete run every
week or before a release corrects the rest.

## Three questions about one pull request

Mutation testing answers one question very well: would my tests notice a fault
here? Two cheaper questions come before it.

| Question | Answered by |
|---|---|
| Did any test run the code I changed? | A coverage record |
| Do the old tests still pass on the new code? | The tests from before the change |
| Would a test notice a fault in it? | Mutants |

Variance Authority answers the first two.

**Did any test run it?** Its record of [the functions and branches each test
ran](../execution-record.md) finds changed code that no test ran. A mutant there
cannot be killed, so write the test first. `variance review
--fail-on-uncovered` [exits with
1](../compare-coverage.md#what-it-does-not-replace) in that case.

**Do the old tests still pass?** A pull request that edits the code and its test
together can hide a change of behaviour. [Janus](../janus.md) runs the test file
from the main branch on your new code:

```bash
variance janus --since main --file src/price.test.js -- node --test src/price.test.js
```

A failure means that behaviour changed. You decide whether that was the
intention.

Neither one replaces a mutant. [A test can run a line and check nothing about
it](../own-fewer-tests.md#earned-and-accidental-coverage), and only a planted
fault shows that.

## An order that saves time

1. Find the changed code that no test ran, and test it.
2. Run the old tests on the new code if the pull request edits tests.
3. Run Stryker with `--incremental` on what remains.

If you maintain a small library and a full Stryker run fits in your CI time, you
do not need the first two steps. Stryker reports uncovered mutants as `NoCoverage`
itself, and its result is the stronger one. The first step costs a recorded test
run and [some setup](../test-an-edit.md#wrap-once-then-set-one-variable), so it is
worth adding when the record also shortens your test runs.
