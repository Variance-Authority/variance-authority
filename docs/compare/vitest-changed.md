# What `vitest --changed` follows, and what `recordDependencies` adds

`vitest --changed` runs the test files that depend on the files you changed.
Vitest has two ways to know those dependencies: it reads the imports before the
run, or, with `recordDependencies`, it remembers what each test file loaded last
time. This page takes one small module through both, with the cases each one
misses, to see which tests are still left to skip.

Written in December 2026 from public sources. Vitest and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## Two functions in `money.ts`

The module is one that many tests load:

```ts
// src/money.ts
export function round(value: number) {
  return Math.round(value * 100) / 100;
}

export function convert(value: number, rate: number) {
  return round(value * rate);
}
```

Suppose `cart.test.ts` calls `round`, and `exchange.test.ts` calls `convert`. If
you edit the body of `convert`, only `exchange.test.ts` runs the code you
touched. Which of the two will `--changed` run?

## Following the imports to a test

Vitest first needs to know what changed. Without an argument,
[`--changed`](https://vitest.dev/config/changed) uses your uncommitted files,
and `--changed HEAD~1` or `--changed origin/main` adds the commits since that
point. Vitest then transforms each test file and everything it imports, and
keeps the test files that lead to a changed file. Both of ours lead to
`money.ts`, so both run.

Some files belong to every test, so a change to one of them reruns everything:
a setup file, a global setup, an `.env` file or the project config, including
what the config imports. The same happens for a file that matches
[`forceRerunTriggers`](https://vitest.dev/config/forcereruntriggers), which
contains `**/package.json` by default. A dependency update that edits only the
lockfile does not match it, so if you want that to run the suite, add your
lockfile to the list:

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

## Remembering what the last run loaded

All that transforming happens before the first test starts. Vitest 5.1 added a
way to avoid it,
[`experimental.recordDependencies`](https://vitest.dev/config/experimental#experimental-recorddependencies),
which is off by default. Each run writes down the files a test file loaded,
beside Vitest's results cache, and the next `--changed` reads that list instead
of transforming a module graph first. A test file with no list always runs.

Because the list follows the run, it has the limits of a run:

- A dynamic `import()` that was not called is absent from it.
- So is a module that `vi.mock` replaced with a factory, and a file read with
  `fs`.
- The cache directory has to be kept between CI jobs, or every file runs again.

For the edit to `convert`, the answer stays the same. `cart.test.ts` loads
`money.ts` to reach `round`, so the file is on its list too.

## Loaded, but not called

Both ways answer with files, and a file is loaded whole, whichever of its
functions the test calls. To leave `cart.test.ts` out, something has to know
which functions ran. The last column below adds that answer, for the edit to
`convert` and for two others:

| Edit in `money.ts` | Imports read | Files loaded | Functions run |
|---|---|---|---|
| The body of `convert` | both | both | `exchange.test.ts` |
| The body of `round` | both | both | both |
| A comment | both | both | neither |

An edit to `round` still needs both tests, because `convert` calls it.

The last column is how Variance Authority selects. It places
probes in your code as Vitest transforms it, and keeps [the functions and
branches each test file ran](../execution-record.md). Git supplies the changed
lines, and [the test files that ran none of them are left
out](../selecting.md#how-precisely-a-suite-selects).

## What it costs to know which function ran

- Probes run with your tests, so a recorded run is slower than a plain one.
  [How much slower was measured on a large unit
  suite](../coverage-test-selection.md#what-variance-authority-does-about-each).
- Each test file needs [its own module
  graph](../selecting.md#a-record-needs-a-module-graph-per-test-file), so
  `isolate: false` does not fit.
- The record has to be [shared with CI](../sharing.md), and it does not show
  [an undeclared file read or a changed environment
  variable](../selection-safety.md#what-no-record-shows).
- It works with `vitest run`, not in watch mode. [The Vitest page](../vitest.md)
  has the setup.

## Which one to start with

Start with `--changed`. It needs no setup, and in a project with small modules
the files a test loads and the functions it runs often give the same list of
tests. When the wait before the first test is the problem, try
`recordDependencies`.

For an edit to `convert`, the two lists differ by one test file, `cart.test.ts`,
which loads `money.ts` and does not call `convert`. Recording functions is worth
its cost when a few shared modules like this one put most of your test files in
every selection.
