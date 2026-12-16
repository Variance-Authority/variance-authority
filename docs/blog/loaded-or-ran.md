# You changed one function. Which tests should run?

Running every test after every edit is safe and slow. Running the right ones is quick, if you know which they are. So you ask your test runner: here is my edit, which tests does it affect?

We did this in our own repository, the one that holds [Variance Authority](../README.md). It has 1,386 unit test files. We edited one file of 133 lines, and tried to find out which of the 1,386 needed to run. We got three answers:

| How we asked | Test files |
| --- | --- |
| Which tests import this file, says the test runner | 46 |
| Which tests load this file, says a record of the last run | 1,063 |
| Which tests run the function we changed, says the same record | 33 |

The first two questions sound like the same question. One answer is 23 times the other. This post finds out why, and what each answer is good for.

## The file

It is called `hash.ts`, and it makes short codes out of things. Several small functions live in it. Two of them are important for us:

```ts
// hash.ts, much shortened
export function digestString(text) { /* a short code for any text */ }
export function fileNameFor(name)  { /* a safe file name */ }
```

`digestString` is used all over the project. `fileNameFor` is used in a few places, and `digestString` knows nothing about it. They are neighbours because somebody put them into one file. We edit `fileNameFor`.

## The first way: follow the imports

You can find tests without running anything. Every file says at its top what it needs:

```ts
import { fileNameFor } from './hash.ts'
```

So start at the file you edited. Who imports it? Who imports those? Go on until you arrive at tests. All the tests you reach are connected to your edit, and the rest are not. It is like finding everybody who could have caught a cold from one person: list who met them, then who met those.

This is simple, quick, and needs no preparation. [Vitest](https://vitest.dev/config/changed) does it with `--changed`, [Jest](https://jestjs.io/docs/cli) with `--onlyChanged`, and many build tools in one form or another.

It answers the question "which tests could reach this file?", and it has no opinion about what they do there. If a test needs `digestString`, it needs the file, so it is connected to `fileNameFor` as well. A file is opened whole.

### The barrel makes it worse

There is a pattern that connects nearly everything. A package often has one file, usually `index.ts`, that passes on all the others:

```ts
// index.ts
export * from './hash.ts'
export * from './colour.ts'
export * from './clock.ts'
```

It is convenient for people who use the package, and it is called a barrel. Now a test that only wants the clock imports `index.ts`, and through it the hashes and the colours. JavaScript really opens all of them and runs each from top to bottom. The connection isn't imaginary: if `hash.ts` contained a mistake that stops it from loading, the test of the clock would fail.

But nobody in that test calls `fileNameFor`. Change what it returns, and the test of the clock can't notice.

So we expected the import answer to be too large. But it was 46, and 1,063 test files load this file. The list wasn't too long. It was far too short. To find out why, we first need to know where the 1,063 comes from.

## The second way: a counter in the door

How could you know that nobody called `fileNameFor`? Reading the code doesn't always tell you. A call can depend on a value, or on a click. So let the program say it itself.

Before the tests run, put a counter at the beginning of every function:

```ts
let loaded = 0, a = 0, b = 0

loaded++                                            // the file itself
export function digestString(text) { a++; /* … */ }
export function fileNameFor(name)  { b++; /* … */ }
```

Nobody does this by hand. A tool adds the counters while the files are being loaded, and your own files stay as they are. Classic coverage does this too, and then adds up everything into one number for the whole suite.

We need one small change: don't add it up. Run one test file, read the counters, write them down, set them to zero, and go to the next:

```text
                      loaded    digestString    fileNameFor
clock.test.ts            1            0              0
report.test.ts           1            4              0
file-name.test.ts        1            0              7
```

That is a record of which test ran what. Look at it from the other side, down a column, and it answers our question: who ran `fileNameFor`? Only `file-name.test.ts` did.

Here is what the record of our repository says about this one file:

| What | Test files |
| --- | --- |
| Loaded the file | 1,063 |
| Ran `digestString` | 979 |
| Ran `digestBytes`, another small function | 8 |
| Ran `fileNameFor` | 33 |

Look at the first two rows. Most tests that load the file do run something in it, so "loaded" isn't a silly answer. If you edit `digestString`, the counters say 979 test files, not far from everybody who loaded the file. But if you edit `fileNameFor`, then 33 files can notice, and the other 1,030 came to this file for something else, or only passed through.

**An import tells you who could, as far as the imports go. A counter tells you who did.**

## Why the first answer was too small

Back to the 46. The record says that 1,063 test files load `hash.ts`. Following the imports found 46. They can't both be right, and the record doesn't invent: each of those files really loaded it.

We looked at who was in the 46. They were all from one package, `core`, where `hash.ts` lives. Not a single test of the other packages was there. So we took one of these other tests and followed the imports by hand:

```text
a test in another package
  → import … from '@variance-authority/core/format'
  → package.json of core says: that is dist/format/index.js
  → dist/format/hash.js
```

Our repository holds many packages, and they use each other as you would use them after `npm install`: not the source, but the built copy in `dist/`. We edited `src/format/hash.ts`. The test imports `dist/format/hash.js`. These are two files with two names, and no import leads from one to the other. What connects them is the build, and the build isn't an import.

The walk did its work perfectly. It arrived at the edge of what imports can tell, and stopped without a word.

How does the record know? When TypeScript builds a file it can leave a *source map* next to it, a table that says "this line came from that line". The counters in the built copy are translated back with that table, so they are written down under `src/format/hash.ts`.

And now count what would have happened. 33 test files run `fileNameFor`. The import walk names one of them. If you trusted it and broke the function, 32 test files that could notice would never be asked. Too many tests cost you minutes. Too few cost you the thing you run tests for, and nothing on the screen looks different.

This isn't a defect of Vitest. A walk over imports can only use imports. The lesson is to know where yours ends. In a project that is one package, or where packages import each other's source, it doesn't end there.

## What the counter can't see

It would be a nice end to say: use the counters, they know. They have their own edges.

**Code that runs while loading.** At the top of `hash.ts`, above the functions we showed, there is a line that says `const PREFIX = 'v1'`. It runs once, when the file is loaded, before any test has begun. No function is running, so no function's counter moves. But every code this file makes begins with `v1`, and an edit to that line can break hundreds of tests. For such a line the right answer is the large one: everybody who loaded the file. So a tool must keep both columns, and know which of them to read.

**Another process.** Some tests start your program as a command and look at what it prints. Then the counters move in the other process, and the test that started it knows nothing. Such tests need a note, written by a person, that says which program they start. 28 of our test files have one.

**One script for everybody.** Tests that run in a browser often load one big prepared script into the page, made of many files. We have 90 test files like that, and we decided that an edit to any part of the script reruns all 90. That is the import answer again, chosen on purpose, because a careful answer was not worth its price there.

**Yesterday.** The record describes a run in the past. The function you wrote this morning is in no column. If an edit makes a test take another path, the record still shows the old one. So a tool needs a rule for everything that is newer than the record, and the honest rule is usually "if you don't know, run it".

| | Imports | Counters |
| --- | --- | --- |
| Needs a run first | no | yes |
| Can be out of date | no | yes |
| Sees through a build | no | with source maps |
| Sees a program started as a command | no | only with help |
| Knows which function was used | no | yes |

## And did they check anything?

One more step, and a warning. A test that ran your function is a test that *could* notice your edit. It doesn't follow that it would. It may run the function on the way to something else and never look at the result. Of our 33, some are about file names, and others only save a file somewhere and don't care what it is called.

So the record is good at telling you what you can leave out. If a test never ran the function, not even in another process, it won't notice the edit. It is weaker in the other direction. How to find out who is really looking is the subject of [another post](the-missing-line.md).

## Where it stops working

- **When the suite is quick.** If all your tests take 15 seconds, run all of them. Every tool that chooses can choose wrongly, and you would be taking that risk to save 10 seconds.
- **When the edit isn't code.** A new version of a library, a setting, a file with data that a test reads: no function changed, and neither way sees it without extra rules.
- **When tests depend on each other.** If one test passes only because another ran before it, then leaving out the first breaks the second. It isn't the tool's mistake, but you will meet it on the first day.

## Try it

Make a small edit to a function that you know well, and write down how many test files you think can notice. Then ask:

```bash
vitest list --filesOnly --changed HEAD
jest --listTests --onlyChanged
```

If the list is far too long, look for a barrel. Pick one test that goes through it, import from the file directly, commit that, and ask again after your small edit. If it is too *short*, look at how your packages find each other. Open one `package.json` and see whether `exports` or `main` points to source or to something that was built.

To find out who really runs the function without any new tool, put `throw new Error('here')` on its first line and run everything once. If your packages use each other's built copies, build first, or you will repeat our 46. The tests that fail are your 33. Then take the line out again.

## How this was run

Run on 16 December 2026, on [our repository](https://github.com/Variance-Authority/variance-authority) at `3d51521a3`, with [Vitest](https://vitest.dev) 5.1.0.

- The file is `packages/core/src/format/hash.ts`, and it has more functions than the three in the table. The 46 come from `vitest list --filesOnly --changed HEAD`, and are the same for an edit anywhere in the file.
- "Ran" means in one recorded run of the whole suite, with our own tool, Variance Authority 0.39.0, built from source. We didn't break `fileNameFor` and run all 1,386 files to check that nobody outside the 33 notices. [Selection safety](../selection-safety.md) lists what can make a record like this go wrong.
- With `throw` on the first line, a test that catches errors will not fail, so you may count a few too few.
- We did not run the Jest command. It is from its documentation.
