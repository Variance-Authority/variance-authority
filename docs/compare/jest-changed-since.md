# Which tests `jest --changedSince` runs, and which it misses

Jest can run only the tests related to your changes. `--changedSince=main`
starts from a branch, `--onlyChanged` from your uncommitted files, and
`--findRelatedTests` from a list you give it. This page explains what "related"
means to Jest, why one edit can select far more tests than it should, and which
changes select none.

Written in December 2026 from public sources. Jest and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Pick the flag by where the change is

All three are described in [Jest's CLI
reference](https://jestjs.io/docs/cli).

| Your situation | Command |
|---|---|
| Uncommitted edits | `jest --onlyChanged` |
| Uncommitted edits and the last commit | `jest --changedFilesWithAncestor` |
| A pull request | `jest --changedSince=origin/main` |
| A pre-commit hook that has the file names | `jest --findRelatedTests src/price.ts` |

The first three need a Git or Mercurial repository. The last one needs neither,
because you name the files.

## Related means "imports it, directly or through other files"

Jest reads the `import` and `require` statements of your files and follows them
backwards from each changed file to the tests. It does not run anything to
decide. Now add an index file:

```ts
// src/utils/index.ts
export { formatDate } from './date';
export { formatPrice } from './price';
```

```ts
// src/calendar.test.ts
import { formatDate } from './utils';
```

Edit `price.ts`, and `calendar.test.ts` runs. It never formats a price, but it
imports `index.ts`, which imports `price.ts`. The result is correct for an
import graph: loading a module can run code, so the import is a real
dependency. In a project where most tests import such index files, most edits
select most tests.

You can reduce this without a new tool. Import from `./utils/date` in the test
and in the code it tests, and the path to `price.ts` is gone.

## Changes that select nothing

- **A dependency update.** Jest's graph does not include `node_modules`, and a
  change to `package.json` or the lockfile is not treated as a change to your
  code. The [request to run everything in that
  case](https://github.com/jestjs/jest/issues/8702) was closed as not planned.
  Check for a changed lockfile in your CI script, and run plain `jest` then.
- **A dynamic `require`.** The reference states that `--onlyChanged` needs a
  static dependency graph. A path built at run time is not in it.
- **A file the test reads.** A fixture opened with `fs.readFileSync` is not an
  import.

## Start from what each test ran

Variance Authority adds a second source to the import graph: a
[record of the functions and branches each test file ran](../execution-record.md).
In the example, `calendar.test.ts` loaded `price.ts` but never called
`formatPrice`, so a change inside `formatPrice` leaves it out. A change to code
that runs while `price.ts` loads still selects it.

It treats the lockfile differently too. A new version of a package selects
[the tests of the code that imports the
package](../changes-before-and-beyond.md#what-a-bumped-package-reaches).

You wrap your Jest 30 config with `withTestSelection`, run the suite once to
record it, and then set one variable:

```bash
VARIANCE_AUTHORITY_SINCE= npx jest
```

[The Jest page](../jest.md) has the setup. The record needs to be kept and
shared between CI runs. A fixture read by path stays invisible until you
[declare it](../selecting.md#where-sourcedirs-starts-the-answer), and selection
does not work in watch mode.

## Keep `--changedSince` for these projects

- The whole suite finishes in a minute or two.
- You want fewer tests before a commit, and CI runs all of them anyway.
- You are on a Jest version before 30.
- Your files import each other directly, and the selected list is already short.

Nothing has to be stored for `--changedSince`, and nothing can go out of date.
That is worth more than a shorter list in a small project.
