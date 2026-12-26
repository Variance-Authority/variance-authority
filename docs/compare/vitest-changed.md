# What `vitest --changed` follows, and what `recordDependencies` adds

`vitest --changed` runs the test files that depend on the files you changed.
Vitest has two ways to know those dependencies: read the imports before the run,
or remember what each test file loaded last time. This page compares the two,
with the cases each one misses, and shows what is left to skip after both.

Written in December 2026 from public sources. Vitest and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Reading the imports

Without an argument, [`--changed`](https://vitest.dev/config/changed) uses your
uncommitted files. `--changed HEAD~1` or `--changed origin/main` adds the
commits since that point. Vitest then transforms each test file and everything
it imports, and keeps the test files that lead to a changed file.

Some files belong to every test. A change to a setup file, a global setup, an
`.env` file or the project config, including what the config imports, reruns
everything. So does a file that matches
[`forceRerunTriggers`](https://vitest.dev/config/forcereruntriggers), which
contains `**/package.json` by default. A dependency update that edits only the
lockfile does not match it. Add your lockfile to the list if you want that to
run the suite:

```ts
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    forceRerunTriggers: [
      ...configDefaults.forceRerunTriggers,
      '**/pnpm-lock.yaml',
    ],
  },
});
```

## Remembering what was loaded

Vitest 5.1 added
[`experimental.recordDependencies`](https://vitest.dev/config/experimental#experimental-recorddependencies),
off by default. Each run writes down the files a test file loaded, beside
Vitest's results cache, and the next `--changed` reads that list. There is no
module graph to transform first, and a test file with no list always runs.

The list follows the run, so it has the limits of a run. A dynamic `import()`
that was not called is absent. So is a module that `vi.mock` replaced with a
factory, and a file read with `fs`. The cache directory has to be kept between
CI jobs, or every file runs again.

## Loaded is not the same as called

Both ways answer with files. Here is a module that many tests load:

```ts
// src/money.ts
export function round(value: number) {
  return Math.round(value * 100) / 100;
}

export function convert(value: number, rate: number) {
  return round(value * rate);
}
```

Suppose `cart.test.ts` calls `round`, and `exchange.test.ts` calls `convert`.

| Edit in `money.ts` | Imports read | Files loaded | Functions run |
|---|---|---|---|
| The body of `convert` | both | both | `exchange.test.ts` |
| The body of `round` | both | both | both |
| A comment | both | both | neither |

The last column is how Variance Authority selects. It places
probes in your code as Vitest transforms it, and keeps [the functions and
branches each test file ran](../execution-record.md). Git supplies the changed
lines, and [the test files that ran none of them are left
out](../selecting.md#how-precisely-a-suite-selects).

## The cost of the last column

- Probes run with your tests, so a recorded run is slower than a plain one.
  [How much slower was measured on a large unit
  suite](../coverage-test-selection.md#what-variance-authority-does-about-each).
- Each test file needs [its own module
  graph](../selecting.md#a-record-needs-a-module-graph-per-test-file), so
  `isolate: false` does not fit.
- The record has to be [shared with CI](../sharing.md), and it cannot see
  [an undeclared file read or a changed environment
  variable](../selection-safety.md#what-no-record-shows).
- It works with `vitest run`, not in watch mode. [The Vitest page](../vitest.md)
  has the setup.

## Which one to start with

Start with `--changed`. It needs no setup, and in a project with small modules
the third column and the fourth are often the same list. Try
`recordDependencies` when the wait before the first test is the problem. Record
functions when a few shared modules put most of your test files in every
selection.
