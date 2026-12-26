# When Datadog Test Impact Analysis skips a test

Datadog Test Impact Analysis, formerly Intelligent Test Runner, skips a test
that has already passed on the same code. "The same code" has an exact meaning,
and most surprises come from it. This page explains the rule on four commits,
lists the files you must tell Datadog about, and shows how to decide between
file coverage and something finer.

Written in December 2026 from public sources. Datadog and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The rule: an earlier pass with identical files

Datadog collects per-test coverage, so it knows the files each test used. It
[skips a test](https://docs.datadoghq.com/cicd/features/test_impact_analysis/how_it_works/)
if some earlier commit has a passing run of it in which all those files, and all
tracked files, were identical to the current ones.

Take one test that covers `cart.ts` and `money.ts`:

| Commit | Change | The test |
|---|---|---|
| 1 | First run | Runs, passes |
| 2 | `README.md` | Skipped: both files match commit 1 |
| 3 | `cart.ts` | Runs, fails |
| 4 | `cart.ts` put back as it was | Skipped: both files match commit 1 |

Commit 4 shows what is special here. Datadog does not ask what changed since the
last commit. It searches earlier results for a match. So a failure alone does not force
another run. If commit 4 had changed only `README.md`, the test would run again,
because no passing run has the `cart.ts` of commit 3. Put the old `cart.ts` back,
and the pass from commit 1 matches.

## Files that coverage does not contain

A test can depend on a file that no coverage tool reports. [Datadog
names](https://docs.datadoghq.com/tests/test_impact_analysis/) library versions,
compiler options, external services and the data files of data-driven tests.
With the default settings, a change to one of those can skip a test that should
run. You have three controls:

- **Tracked files.** A change to a file in this list runs every test. Add your
  lockfile or `package.json`, `pom.xml`, `requirements.txt` and `Dockerfile`.
- **Unskippable tests.** Mark a test that reads outside data, and it always
  runs.
- **`ITR:NoSkip`** in a commit message runs everything once.

The default branch runs all tests, so a wrong skip is found after the merge.

## Files are the unit

Coverage is kept as a list of files. An edit to `money.ts` runs each test that
covered `money.ts`, whichever function was edited. In JavaScript, Datadog
[skips whole test
files](https://docs.datadoghq.com/tests/test_impact_analysis/setup/javascript/).
If a test file loads most of your application, most edits run it.

Variance Authority also skips whole test files, but it keeps the
[functions and branches](../execution-record.md) each one ran. A changed line in
`money.ts` selects the test files that ran that function. A comment in a
JavaScript or TypeScript file selects none. A new version of a package selects
[the tests of the code that imports
it](../changes-before-and-beyond.md#what-a-bumped-package-reaches), where a
tracked lockfile runs all of them.

It compares differently too. It reads the Git diff from the commit of its
record, and it does not search older runs. If the last recorded run was at
commit 3, commit 4 is a change, and the test runs.

## What you would take on

Datadog hosts the coverage and the results. With Variance Authority you
[keep the record yourself](../sharing.md) in storage your CI can read, and add a
wrapper to your runner's configuration. There is no dashboard of past runs.
Outside JavaScript, [`variance select` prints the files to
skip](../supported-frameworks.md) and your script passes them on. A dependency
that no record shows, such as an environment variable, [is a risk with
both](../selection-safety.md#what-no-record-shows).

Stay with Datadog if your tests already report to it and the share it skips is
good. Look at the skipped percentage on ordinary pull requests first. If one or
two shared files explain the low ones, finer coverage can help. If a tracked
file explains them, shorten that list before you change the tool.
