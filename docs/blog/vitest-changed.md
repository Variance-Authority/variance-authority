# What `vitest --changed` does at a barrel file

Vitest can run only the tests related to your uncommitted changes. The flag is built in, needs no setup, and is right to run too much when it isn't sure. In one common project layout it is nearly always unsure. We edited a comment in TanStack Query and 145 of 188 test files ran. This post is about why, and about when an [execution record](../execution-record.md) is worth the trouble.

## The target: a comment behind `index.ts`

`query-core` has the layout you would expect of a library: 23 source files, and an `index.ts` that exports most of them. A file like that is called a barrel. The adapters for React, Vue, Solid and the rest import from the barrel, and so do many of the core's own tests.

We changed a comment in `queryObserver.ts` and ran:

```bash
vitest run --changed HEAD
```

Vitest ran 145 test files with 2,637 tests, in 12 seconds. The full suite takes about 19.

## It did what it promises

[`--changed`](https://vitest.dev/config/changed) asks git for the changed files, then follows imports: which test files import the changed file, directly or through others? With a barrel, the answer is nearly everybody.

A test that imports `useMutation` through the barrel loads `queryObserver.ts` as well. It may never call anything in it. The import graph can't tell, because the import is real: if `queryObserver.ts` threw an error while loading, that test would fail. Given only imports, 145 is the correct answer.

Jest's `--changedSince` uses the same method and has the same property. So does any tool that reads only imports.

## What a record adds

[Variance Authority](../README.md) keeps such a record: while the suite runs, it notes which functions and branches each test ran. Then it can separate a test that *loaded* a module from one that *ran* something in it.

For the comment, it selected nothing, since the code is unchanged. For a change in the body of `onQueryUpdate`, in the same file, it selected 68 test files.

```mermaid
xychart-beta horizontal
  accTitle: Test files selected for an edit in queryObserver.ts
  x-axis ["record, comment", "record, method body", "--changed, either edit", "every test file"]
  y-axis "test files" 0 --> 190
  bar [0, 68, 0, 0]
  bar [0, 0, 145, 0]
  bar [0, 0, 0, 188]
  bar [0, 0, 0, 0]
```

Sixty-eight is still a lot. `onQueryUpdate` is central, and no method makes a central function cheap to change. The other end of the range shows more. `streamedQuery.ts` is behind the same barrel, and only 4 test files run anything in it.

## Four ways to live with a barrel

A record is one answer, and the most work to keep. Here are the others, in the order we would try them.

1. **Do nothing.** Seven seconds were saved here. If your suite takes 19 seconds, run it.
2. **Import from the module in your own tests.** A test inside the package can import `../queryObserver` instead of `..`. Then `--changed` becomes precise for that test at no cost. Tests in other packages can't do this if they should use the public interface.
3. **Split the barrel**, if it contains things that are used separately. This helps bundlers and startup time too, and it is a change to your public interface, so test selection alone is not a good enough reason.
4. **Keep a record**, when the suite is slow enough to matter and the barrel has to stay.

A record is something to look after. It comes from a run, it has to be stored, and it gets older as the code changes. `--changed` has none of those problems, because it has no memory.

## What `--changed` does better

- **It works the moment you clone.** No recording, no file to fetch.
- **It can't be out of date.** It reads the code in front of it. A record describes a run in the past, and needs rules for what happened since.
- **It is part of the runner.** Together with watch mode, it gives you a short loop with nothing to learn.
- **It errs towards running more.** If a test could be affected by the way a module loads, it runs.

On that last point: a record must handle code that runs on import as a special case, and a tool that gets this wrong skips a test it should have run. Ask about it before you trust one, including [ours](../selection-safety.md).

Our advice is to start with `--changed`. Look at how many files it picks for a typical edit in the middle of your code. If the number is usually close to all of them, and all of them takes minutes, a record is worth its upkeep. [The Vitest guide](../vitest.md) shows the setup.

## How this was run

Run on 16 December 2026. The machine: M4 Max, 14 cores, 64 GB. The machine was doing other work at the time.

- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, Vitest 4.1.2. variance 0.39.0, built from source.
- `--changed` was run from the repository root on the comment edit. For the edit to the method body we did not run it again: it works by file, and the file is the same.
- The record came from one run of all 188 test files. Each figure is for one edit in one file.
