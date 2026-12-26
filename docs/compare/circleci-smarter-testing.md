# Inside CircleCI's test impact data: why a test was selected

CircleCI Smarter Testing can run only the tests a branch affects, and it decides
from a file of impact data that your default branch produces. So when somebody
edits a comment in `src/tax.ts` and the tests of `src/invoice.ts` run as well,
the reason is written in that file. This page reads it, to explain a selected
test, to find out why too many run, and to add the dependencies that coverage
does not show.

Written in December 2026 from public sources. CircleCI and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The number that both tests share

The file comes from the default branch, where CircleCI runs [an analysis with
coverage
instrumentation](https://circleci.com/docs/guides/test/set-up-test-impact-analysis/).
Its result has two parts: `files` gives each source file a number, a path and a
content hash, and `edges` lists, for each test, the numbers of the files it
covered. A small project with a tax module and an invoice module could produce
this:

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

On your branch, CircleCI computes the hashes again and compares them with these.
If you edit `src/invoice.ts`, the hash of number 2 is different, and since only
`invoice.test.ts` has a 2 in its list, only that test runs. If you edit
`src/tax.ts`, the changed file is number 1, which is in both lists, so both
tests run.

The edges are not the only reason for a test to be selected. It also runs when
it is new, when it failed in the previous run of the branch, or when a file it
covered is gone.

## Why a comment is enough

The edges explain why the invoice test follows `src/tax.ts`, but not yet why a
comment is enough to start it. That is because the hash covers the whole file,
so it is different after an edit to a function and also after an edit to a
comment.

So if a selection looks too large, look for the file numbers that, like number 1
here, appear in most `edges`: a config module, a file of helpers, an index file.
Splitting such a file makes later selections smaller.

A selection can also be too large when you did not touch such a file, because
the impact data came from a distant commit. CircleCI [compares your branch with
the last 100 analysis
runs](https://circleci.com/changelog/test-selection-now-matches-each-branch-with-its-closest-impact-data/)
and uses the closest one, usually the one your branch started from. If the
analysis had not run for a while when you branched, files that others changed in
between look changed on your branch.

## The files that have no number

The opposite problem, too few tests, starts with what is missing from `files`.
Coverage contains source files that ran, so a migration, a dependency manifest
or a template is not there, and an edit to one matches no edge. You name such
files yourself in `.circleci/test-suites.yml`:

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

The first option, `full-test-run-paths`, runs everything when the manifest
changes, while the rule under `test-selection-rules` connects some files, here
the migrations, to one test.

Code that runs in another process can be missing too. CircleCI notes that the
analysis works best when tests call the code in the same process, and a test
that sends requests to a container has no edges into the code of that container.

## Edges to functions instead of files

A comment in `src/tax.ts` selects both tests because an edge in this data points
to a whole file. Variance Authority has the same idea with smaller parts: its
record connects a test file to [the functions and branches it
ran](../execution-record.md). Git reports the changed lines, and [each line is
matched to a function](../selecting.md#how-precisely-a-suite-selects). An edit
to `roundTax` in `src/tax.ts` then selects `invoice.test.ts` only if that test
ran `roundTax`, and an edit to a comment in the file selects neither test.

A test of a service can have a record too, although the service is another
process: a Playwright spec can [include the code a Node service ran for
it](../../packages/playwright-test/README.md#recording-what-a-service-executed).

You give up a managed feature for this. You wrap the runner's configuration,
[store the record](../sharing.md) where your jobs can read it, and give the
checkout [its Git history](../selecting.md#what-a-ci-checkout-needs). The
migration from the previous section is no easier here, because a file read by
path has to be declared in both tools, only [in a different
place](../selecting.md#where-sourcedirs-starts-the-answer).

## Short lists are a reason to stay

Stay with CircleCI's analysis if you use CircleCI, your source files are small
and focused, and the selected lists are short. The setup is one file with one
option in it, and `circleci testsuite doctor` checks it.

If the lists are long, the impact data shows why before you change anything.
Find the changed file's number and see how many tests have it in their `edges`,
as both tests here have the 1 of `src/tax.ts`. Consider functions when the same
two or three numbers explain most of your large runs and you cannot split those
files.
