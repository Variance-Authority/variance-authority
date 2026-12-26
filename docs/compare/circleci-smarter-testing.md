# Inside CircleCI's test impact data: why a test was selected

CircleCI Smarter Testing can run only the tests a branch affects. It decides
from a file of impact data that your default branch produces. This page reads
that data, so that you can explain a selected test, find out why too many run,
and add the dependencies that coverage does not show.

Written in December 2026 from public sources. CircleCI and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Two lists: files and edges

On the default branch, CircleCI runs [an analysis with coverage
instrumentation](https://circleci.com/docs/guides/test/set-up-test-impact-analysis/).
The result has two parts. `files` has a number, a path and a content hash for
each source file. `edges` has the numbers each test covered. A small project
could produce this:

```json
{
  "files": {
    "1": { "path": "src/tax.ts", "hash": "a41f" },
    "2": { "path": "src/invoice.ts", "hash": "09c2" },
    "3": { "path": "src/invoice.test.ts", "hash": "77be" },
    "4": { "path": "src/tax.test.ts", "hash": "e530" }
  },
  "edges": {
    "src/invoice.test.ts": [1, 2, 3],
    "src/tax.test.ts": [1, 4]
  }
}
```

On your branch, CircleCI computes the hashes again and compares. Edit
`src/invoice.ts`, and only `invoice.test.ts` runs. Edit `src/tax.ts`, and both
run.

A test is also selected when it is new, when it failed in the previous run of
the branch, or when a file it covered is gone.

## When too many tests run

The hash covers the whole file. It is different after an edit to a function, and
also after an edit to a comment. So if a selection looks too large, look for
file numbers that appear in most `edges`: a config module, a file of helpers, an
index file. Splitting such a file makes later selections smaller.

Impact data from a distant commit has the same effect. CircleCI [compares your
branch with the last 100 analysis
runs](https://circleci.com/changelog/test-selection-now-matches-each-branch-with-its-closest-impact-data/)
and uses the closest one, usually the one your branch started from. If the
analysis had not run for a while when you branched, files that others changed in
between look changed on your branch.

## When too few tests run

Coverage contains source files that ran. A migration, a dependency manifest or a
template is not there. Name them in `.circleci/test-suites.yml`:

```yaml
name: ci tests
options:
  test-impact-analysis: true
  full-test-run-paths:
    - package-lock.json
  test-selection-rules:
    - test-atom: db/invoices.test.ts
      include: migrations/**/*.sql
```

The first option runs everything. The second connects some files to one test.
CircleCI also notes that the analysis works best when tests call the code in the
same process. A test that sends requests to a container has no edges into the
code of that container.

## Edges to functions instead of files

Variance Authority has the same idea with smaller parts. Its
record connects a test file to [the functions and branches it
ran](../execution-record.md). Git reports the changed lines, and [each line is
matched to a function](../selecting.md#how-precisely-a-suite-selects). An edit to
`roundTax` in `src/tax.ts` selects `invoice.test.ts` only if that test ran
`roundTax`. An edit to a comment in the file selects neither.

A test of a service can have a record too. A Playwright spec can [include the
code a Node service ran for
it](../../packages/playwright-test/README.md#recording-what-a-service-executed).

You give up a managed feature for this. You wrap the runner's configuration,
[store the record](../sharing.md) where your jobs can read it, and give the
checkout [its Git history](../selecting.md#what-a-ci-checkout-needs). A file read
by path has to be declared in both, only [in a different
place](../selecting.md#where-sourcedirs-starts-the-answer).

## Before you change anything

Stay with CircleCI's analysis if you use CircleCI, your source files are small
and focused, and the selected lists are short. The setup is one file with one
option in it, and `circleci testsuite doctor` checks it. Consider functions when the
same two or three file numbers explain most of your large runs and you cannot
split those files.
