# `proves` under ts-jest, type-checking

The repository compiles its own Jest fixtures with `@swc/jest`, which strips
types without checking them. ts-jest, the usual way to run a TypeScript Jest
suite, type-checks every file it compiles while its diagnostics are on, as they
are by default, and fails the whole test file on a type error. `variance proves`
serves each break as a changed text of the source, so the text it serves is
type-checked there too. This case installs ts-jest and TypeScript 5 for itself,
since the repository's TypeScript 7 has no compiler API for ts-jest to call.

## The files

```
fixture/jest.config.mjs      withTestSelection() over ts-jest, diagnostics on, the case's TypeScript named as its compiler
fixture/tsconfig.json        strict
fixture/src/work.ts          typed functions: one throws, one builds on another
fixture/src/later.ts         a callback run on a timer
fixture/src/table.ts         a function that reads a table typed as pairs, and one whose return type is the array it returns
fixture/test/*.case.ts       a case that expects a throw, work built in a describe body, a case that waits for a timer, cases that read one entry of the table and a returned pair by position
```

The outer test is
[`packages/cli/src/commands/proves-ts-jest.integration.test.ts`](../../packages/cli/src/commands/proves-ts-jest.integration.test.ts):
it records the fixture through the real Jest seam and asks `variance proves`
about each test file.

## Run it

You need a checkout, `yarn install` and `yarn build`. From the repository root:

```bash
yarn vitest run --config vitest.integration.config.mts packages/cli/src/commands/proves-ts-jest.integration.test.ts
```

## What it shows

- The canary sounds, also for a test that reaches a function only through
  work built in a describe body, and a typed function emptied by a break is
  judged.
- A stop inside the served source names the line the checkout holds.
- The fine breaks of work built in a describe body, and of a timer's callback,
  are judged rather than left untried.
- Each entry of a table is removed alone, so the entry no case reads survives by
  its own row.
- An entry removed from an array whose type is inferred changes the type a test
  file sees, and the breaks of its file are still judged: `proves` turns
  ts-jest's diagnostics off for its own runs.
