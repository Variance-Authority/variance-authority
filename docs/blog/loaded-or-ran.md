# Why does one edit run 145 test files?

You change one line, and ask the test runner for the tests that the change affects. It runs most of them. In [TanStack Query](https://tanstack.com/query) we changed a small helper called `streamedQuery`, and [`vitest --changed`](https://vitest.dev/config/changed) named 145 of the 188 test files. Only 4 of them use the helper. Nothing is broken: the runner answered the question "which tests *load* this file?", and we wanted to know which tests *run* this code. This post looks at how a tool can find out each of the two.

## A file that everybody imports

Imagine a tiny library with three files:

```js
// bell.js
export function ring() { return 'ding' }

// lamp.js
export function light() { return 'on' }

// index.js
export * from './bell.js'
export * from './lamp.js'
```

And a test:

```js
import { light } from './index.js'

test('the lamp lights', () => {
  expect(light()).toBe('on')
})
```

Does this test depend on `bell.js`? Follow the imports: the test imports `index.js`, and `index.js` imports `bell.js`. So the answer is yes. JavaScript really does open `bell.js` and run it from top to bottom, and if that file threw an error while loading, the lamp test would fail.

But nobody called `ring`. Change `'ding'` to `'dong'`, and this test can't notice.

A file like `index.js` is called a barrel. Every test that imports anything through it is connected to everything behind it. TanStack Query's core has 23 source files, with one barrel in front of most of them. 145 test files import something through it, directly or through another file. The other 43 don't.

## Put a counter in the door

How could a tool know that nobody called `ring`? Reading the code doesn't always settle it, because a call can depend on a value or on a click. So let the program say it. Before the tests run, put a counter into each function:

```js
// bell.js
export function ring() { count.ring++; return 'ding' }

// lamp.js
export function light() { count.light++; return 'on' }
```

Add a second test that calls `ring()`. Run one test, read the counters, write them down, and set them to zero for the next test:

```text
                      ring   light
the lamp lights          0       1
the bell rings           1       0
```

That table is a record of what each test ran. Coverage tools use the same counters to say whether *any* test ran a line. Here we keep one row per test. And now the question "who runs `ring`?" is answered by reading a column.

A branch gets its own counter too. So the record can tell apart two tests that call the same function and take different sides of an `if`.

## The same edit, asked twice

We recorded TanStack Query's tests that way with our own tool, [Variance Authority](../README.md), and asked both questions about two edits:

| The edit | Files that load it | Files that ran it |
| --- | --- | --- |
| `streamedQuery`, a small helper | 145 of 188 | 4 |
| `onQueryUpdate`, a central method | 145 of 188 | 68 |

The first column can't tell the two edits apart. Behind a barrel everything looks equally important. The second column can, and it also tells you something you didn't ask: how central the code is.

It is not always a small number. In our own repository, one file holds two functions. `fileNameFor` makes file names, and 33 of the 1,384 unit test files run it. `digestString` turns text into a short hash, and 1,057 run it. An edit to the second one is expensive with either question, because most of the suite really uses that function.

## Where it stops working

A counter only knows about code that ran, where it could see it. And running is not checking: one of the 4 tests may run `streamedQuery` and never look at the part you changed. The 4 are the tests that *could* notice. Apart from that, four situations fool a counter:

- **Code that runs while loading.** `const limit = 10` at the top of a file runs once, when the first test imports it, before any test has begun. No row of the table shows it, and every test may depend on it. A tool must treat such lines separately.
- **Another process.** If a test starts your program as a command, the counters are in the other process. In our repository, 28 integration test files have to say in a comment which program they start.
- **A shared script.** Our 90 browser test files all load one script into the page before they start, and it contains code from many files. We told our tool that a change in any of them reruns everything, so an edit there selects all 90.
- **Yesterday's record.** The table describes a run in the past. New code has no row in it, and a tool needs rules for what changed since.

The import graph has its own place to fail: it can't see a program that a test starts as a command either, because nothing imports it. But it needs no earlier run, it is never out of date, and it includes the code that runs while loading. Where there is an import, its mistake is to name too many tests, which is the safe one. The whole suite of TanStack Query took about 15 seconds on our laptop, so the practical answer there is to run everything. Counting pays when the suite takes many minutes.

## Try it

Make a small edit in the middle of your code, and ask for the list in Vitest or in [Jest](https://jestjs.io/docs/cli):

```bash
vitest list --filesOnly --changed HEAD
jest --listTests --onlyChanged
```

If the list is nearly every test file, look for the barrel. In your own package's tests you can walk around it: import from `./bell.js`, not from `./index.js`. We tried that with one small test, and edits to four unrelated modules stopped selecting it.

## How this was run

Run on 16 December 2026.

- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, with [Vitest](https://vitest.dev) 4.1.2. Variance Authority 0.39.0, built from source.
- "Ran it" means in one recorded run of the whole suite. We counted the files, and did not check here that no failing test is left out. [Selection safety](../selection-safety.md) lists what can make that go wrong.
- [Our repository](https://github.com/Variance-Authority/variance-authority) at `63d957bb4`, for the 33, the 1,057, the 28 and the 90.
- The laptop is an Apple M4 Max.
- We did not run the Jest command. It is from its documentation.
