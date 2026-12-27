# Which tests `jest --changedSince` runs, and which it misses

`jest --changedSince=main` runs only the tests related to what changed since a
branch, and "related" can be wider than it sounds: an edit to `price.ts` can run
`calendar.test.ts`, a test that never formats a price. This page follows that
edit to show what "related" means to Jest, why one edit can select far more
tests than it should, and which changes select none.

Written in December 2026 from public sources. Jest and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Pick the flag by where the edit is

Before Jest can look for related tests, it needs to know which files changed.
`--changedSince` starts from a branch, `--onlyChanged` from your uncommitted
files, and `--findRelatedTests` from a list you give it, so the flag to pick
depends on where the edit is now. All of them are described in [Jest's CLI
reference](https://jestjs.io/docs/cli).

| Your situation | Command |
|---|---|
| Uncommitted edits | `jest --onlyChanged` |
| Uncommitted edits and the last commit | `jest --changedFilesWithAncestor` |
| A pull request | `jest --changedSince=origin/main` |
| A pre-commit hook that has the file names | `jest --findRelatedTests src/utils/price.ts` |

The first three need a Git or Mercurial repository, while the last one needs
neither, because you name the files.

## How the calendar test gets on the list

Once it has the changed files, Jest does not run anything to decide which tests
are related. It reads the `import` and `require` statements of your files and
follows them backwards, from each changed file to the tests that import it,
directly or through other files. What brings the calendar test in is an index
file between the two:

```ts
// src/utils/index.ts
export { formatDate } from './date';
export { formatPrice } from './price';
```

```ts
// src/calendar.test.ts
import { formatDate } from './utils';
```

The test wants only `formatDate`, but it imports `index.ts`, which imports
`price.ts`, so an edit to `price.ts` leads back to it. For an import graph that
result is correct, because loading a module can run code, which makes the import
a real dependency. But in a project where most tests import such index files,
most edits select most tests.

You can reduce this without a new tool. Import from `./utils/date` in the test
and in the code it tests, and the path to `price.ts` is gone.

## Changes with no import to follow

If a test is selected because a chain of imports leads to it, then a change
that no such chain reaches selects nothing, even when a test depends on it.
There are three to know about:

- **A dependency update.** Jest's graph does not include `node_modules`, and a
  change to `package.json` or the lockfile is not treated as a change to your
  code. The [request to run everything in that
  case](https://github.com/jestjs/jest/issues/8702) was closed as not planned,
  so check for a changed lockfile in your CI script, and run plain `jest` then.
- **A dynamic `require`.** The reference states that `--onlyChanged` needs a
  static dependency graph, and a path built at run time is not in it.
- **A file the test reads.** A fixture opened with `fs.readFileSync` is not an
  import.

## What the calendar test ran, beside what it imports

The imports say that `calendar.test.ts` can reach `price.ts`, but not whether it
uses anything there. Variance Authority adds a second source to the import graph
that answers this: a
[record of the functions and branches each test file ran](../execution-record.md).
In the example, `calendar.test.ts` loaded `price.ts` but never called
`formatPrice`, so a change inside `formatPrice` leaves it out. A change to code
that runs while `price.ts` loads still selects it, for the same reason that
Jest's answer was correct.

It treats the lockfile differently too: a new version of a package selects
[the tests of the code that imports the
package](../changes-before-and-beyond.md#what-a-bumped-package-reaches).

To get such a record, you wrap your Jest 30 config with `withTestSelection`, run
the suite once, and then set one variable:

```bash
VARIANCE_AUTHORITY_SINCE= npx jest
```

[The Jest page](../jest.md) has the setup. The shorter list has a price, because
the record needs to be kept and shared between CI runs. It also has gaps of its
own: a fixture read by path stays invisible until you
[declare it](../selecting.md#where-sourcedirs-starts-the-answer), and selection
does not work in watch mode.

## Keep `--changedSince` when one extra test is fine

Nothing has to be stored for `--changedSince`, and nothing can go out of date,
which in a small project is worth more than a shorter list. Keep it when one of
these describes your project:

- The whole suite finishes in a minute or two.
- You want fewer tests before a commit, and CI runs all of them anyway.
- You are on a Jest version before 30.
- Your files import each other directly, and the selected list is already short.
