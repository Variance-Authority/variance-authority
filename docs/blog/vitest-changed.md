# What `vitest --changed` does at a barrel file

[Vitest](https://vitest.dev) can run only the tests related to your uncommitted changes. The flag is built in, needs no setup, and answers one question exactly: which test files import what you changed? In [TanStack Query](https://tanstack.com/query) the answer for a change to one method was 145 of 188 test files. [Variance Authority](../README.md) answers a different question, which test files *ran* what you changed, and named 68. For a smaller helper it named 4, and `--changed` again 145. This post is about why the two differ so much here. For many projects the conclusion is still to use `--changed`, or to run everything.

## The target: the files behind `index.ts`

`query-core` has 23 source files. One of them, `index.ts`, exports most of the others. A file like that is called a barrel. The adapters for React, Vue, Solid and the rest import from the barrel, and so do many of the core's own tests.

`--changed` works by file, so any edit to a file gives the same answer. We edited `queryObserver.ts` and ran:

```bash
vitest run --changed HEAD
```

| What ran | Test files | Time |
| --- | --- | --- |
| Everything | 188 | 14.4 s |
| `--changed`, after the edit | 145 | 11.9 s |

The edit was a comment. A change to the code gives the same list, because the unit is the file.

## Why 145 is the right answer

[`--changed`](https://vitest.dev/config/changed) asks git for the changed files, then follows imports to the test files, directly or through other files. With a barrel, that connects nearly everybody.

A test that imports `useMutation` through the barrel loads `queryObserver.ts` as well. It may never call anything in it. The import is still real: if `queryObserver.ts` threw an error while loading, that test would fail. The import graph has no way to know that this test never creates an observer.

We saw the same for a second file. For an edit to `streamedQuery.ts`, a small helper, Vitest lists the same 145 files.

## What a record adds

Variance Authority keeps an [execution record](../execution-record.md): while the suite runs, it notes which functions and branches each test ran. Then it can separate a test that *loaded* a module from one that *ran* something in it.

```mermaid
xychart-beta horizontal
  accTitle: Test files selected for two edits behind the barrel
  x-axis ["onQueryUpdate, by the record", "streamedQuery, by the record", "either one, by --changed", "every test file"]
  y-axis "test files" 0 --> 190
  bar [68, 4, 0, 0]
  bar [0, 0, 145, 0]
  bar [0, 0, 0, 188]
  bar [0, 0, 0, 0]
```

We added one statement to the body of `onQueryUpdate` and ran `variance select`. It selected 68 test files. That method is central, and many tests do run it. Only 4 test files run anything in `streamedQuery.ts`.

A comment is a separate case. `--changed` selects the same 145 files for it, and Variance Authority selects none. The record has nothing to do with that: Variance Authority compares the code without its comments and finds no change.

Running the 68 files took 6.7 seconds. For this edit the record saves about five seconds over `--changed`, and eight over running everything. That is not worth maintaining a record for. We expect it to be worth it when a suite takes many minutes, and did not measure one here.

## Four ways to live with a barrel

In the order we would try them:

1. **Do nothing.** If your suite takes 15 seconds, run it. If most of your edits are in files that few tests import, `--changed` is already a short list.
2. **Import from the module in your own tests.** A test inside the package can import `../queryObserver` instead of `..`. We tried that with a small test. Edits to four other modules (`streamedQuery`, `mutationObserver`, `infiniteQueryObserver` and `queryClient`) stopped selecting it. Edits to `query.ts` and `utils.ts` still did, because the observer itself imports them. Tests in other packages can't do this if they should use the public interface.
3. **Split the barrel**, if it contains things that are used separately. This changes your public interface, so test selection alone is not a good enough reason.
4. **Keep a record**, when the suite is slow enough that people wait for it and the barrel has to stay.

A record comes from a run, it has to be stored, and it gets older as the code changes. `--changed` has none of those problems, because it remembers nothing.

To decide, run `vitest list --filesOnly --changed HEAD` after a typical edit in the middle of your code. If it lists nearly every file, and running nearly every file takes minutes, try a record. [The Vitest guide](../vitest.md) shows the setup.

## What `--changed` does better

- **It works the moment you clone.** No recording, no file to fetch.
- **It can't be out of date.** It reads the code in front of it. A record describes a run in the past, and needs rules for what happened since.
- **It is part of the runner**, and watch mode uses the same import graph while you edit.
- **It includes tests that only load a module.** A record must handle code that runs on import as a special case, and a tool that gets this wrong skips a test it should have run. Ask about it before you trust one, including [ours](../selection-safety.md).

## How this was run

Run on 16 December 2026, on an M4 Max with 14 cores and 64 GB that was busy with other work, so the times are rough. Each is one run.

- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, Vitest 4.1.2. Variance Authority 0.39.0, built from source.
- The edit for the timed `--changed` run was a comment in `queryObserver.ts`. For `streamedQuery.ts` we listed the files and did not run them.
- The direct import was tried with one small test, written for this post, and six edits.
- All times are for Vitest without Variance Authority's plugin. With the plugin recording, the whole suite took 14.8 seconds. We did not measure what the record costs on a larger suite.
