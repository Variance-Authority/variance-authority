# Everybody loads it, hardly anybody calls it

The repository that holds [Variance Authority](../README.md) has 1,386 unit test files, and running all of them after every small edit is safe, and slow. Running the right ones is much quicker, provided you know which ones they are. So we edited a single function in a file of 133 lines, asked which of the 1,386 needed to run, and got three answers:

| How we asked | Test files |
| --- | --- |
| Which tests import this file, says the test runner | 46 |
| Which tests load this file, says a record of the last run | 1,063 |
| Which tests run the function we changed, says the same record | 33 |

The first two sound like the same question asked twice, and yet one answer is 23 times the other. This post is about where the difference comes from, and what each kind of answer is good for.

## Two neighbours in one file

The file is called `hash.ts`, and it makes short codes out of things. Several small functions live in it, two of which matter for this story:

```ts
// hash.ts, much shortened
export function digestString(text) { /* a short code for any text */ }
export function fileNameFor(name)  { /* a safe file name */ }
```

`digestString` is used all over the project, while `fileNameFor` is used in a few places, and `digestString` knows nothing about it. They are neighbours only because somebody put them into one file. The one we edit is `fileNameFor`.

## Who met whom

You can look for the tests without running anything, because every file says at its top what it needs:

```ts
import { fileNameFor } from './hash.ts'
```

So you start at the file you edited, ask who imports it, then who imports those, and go on until you arrive at tests. It works the way you would find everybody who could have caught a cold from one person: you list who they met, and then who those people met. Whoever you reach is connected to your edit, and the rest are not.

This is simple and quick and needs no preparation, and so [Vitest](https://vitest.dev/config/changed) does it with `--changed`, [Jest](https://jestjs.io/docs/cli) does it with `--onlyChanged`, and many build tools do it in one form or another. What it answers is which tests *could reach* this file, and it has no opinion about what they do once they are there. A file is opened whole, so a test that needs `digestString` is connected to `fileNameFor` as well, whether it cares or not.

### The barrel makes it worse

Then there is a pattern that connects nearly everything. A package often has one file, usually `index.ts`, that passes on all the others:

```ts
// index.ts
export * from './hash.ts'
export * from './colour.ts'
export * from './clock.ts'
```

It is called a barrel, and it is convenient for people who use the package. But now a test that only wants the clock imports `index.ts`, and through it the hashes and the colours, and JavaScript really does open all of them and run each from top to bottom. The connection isn't imaginary, because if `hash.ts` contained a mistake that stops it from loading, the test of the clock would fail. It is only that nobody in that test calls `fileNameFor`, so you can change what it returns as often as you like, and the test of the clock can't notice.

Knowing all this, we expected the import answer to be too large. It was 46, for a file that 1,063 test files load, so the list wasn't too long at all, it was far too short. To find out why, we first need to see where the 1,063 comes from.

## A counter in every door

How could anybody know that a test never called `fileNameFor`? Reading the code doesn't always tell you, because a call can depend on a value, or on a click. So let the program say it itself, by putting a counter at the beginning of every function before the tests run:

```ts
let loaded = 0, a = 0, b = 0

loaded++                                            // the file itself
export function digestString(text) { a++; /* … */ }
export function fileNameFor(name)  { b++; /* … */ }
```

Nobody does this by hand. A tool adds the counters while the files are being loaded, and your own files stay as they are. Classic coverage does the same, and then adds everything up into one number for the whole suite, which is precisely the step we would like to leave out. Instead we run one test file, read the counters, write them down, set them to zero, and go on to the next:

```text
                      loaded    digestString    fileNameFor
clock.test.ts            1            0              0
report.test.ts           1            4              0
file-name.test.ts        1            0              7
```

That is a record of which test ran what, and if you read it down a column instead of along a row, it answers our question. Who ran `fileNameFor`? Only `file-name.test.ts` did.

And here is what the real record, for our repository, says about this one file:

| What | Test files |
| --- | --- |
| Loaded the file | 1,063 |
| Ran `digestString` | 979 |
| Ran `digestBytes`, another small function | 8 |
| Ran `fileNameFor` | 33 |

The first two rows show that "loaded" isn't a silly answer. Most tests that load the file do run something in it, and if you edit `digestString`, the counters give you 979 test files, which isn't far from everybody who loaded it. But if you edit `fileNameFor`, only 33 files can notice, and the other 1,030 came to this file for something else, or were just passing through.

**An import tells you who could, as far as the imports go. A counter tells you who did.**

## So where did a thousand tests go?

Back to the 46. The record says that 1,063 test files load `hash.ts`, and it doesn't invent, because each of those files really loaded it. So the walk along the imports must have missed about a thousand of them.

When we looked at who was in the 46, they were all from one package, `core`, which is where `hash.ts` lives. Not a single test from the other packages was there. So we took one of those missing tests and followed its imports by hand:

```text
a test in another package
  → import … from '@variance-authority/core/format'
  → package.json of core says: that is dist/format/index.js
  → dist/format/hash.js
```

Our repository holds many packages, and they use each other the way you would use them after `npm install`, which is to say through the built copy in `dist/` and not through the source. We edited `src/format/hash.ts`, and the test imports `dist/format/hash.js`. These are two files with two names, and no import leads from one to the other. What connects them is the build, and the build isn't an import. The walk did its work perfectly, arrived at the edge of what imports can tell, and stopped there without a word.

The record can cross that edge because TypeScript, when it builds a file, can leave a *source map* next to it, which is a table that says "this line came from that line". The counters in the built copy are translated back with that table, and so they are written down under `src/format/hash.ts`.

Now count what would have happened to us. 33 test files run `fileNameFor`, and the import walk names one of them. Had we trusted it and broken the function, 32 test files that could notice would never have been asked. Too many tests cost you minutes, while too few cost you the very thing you run tests for, and nothing on the screen looks any different.

This isn't a defect of Vitest, because a walk over imports can only use imports, and the arrangement with `dist/` was entirely our own idea. In a project that is one package, or where packages import each other's source, the walk doesn't end there. The thing to know is where yours does.

## What the counter can't see

It would be a nice end to say that you should use the counters, because they know. Unfortunately they have edges of their own.

**Code that runs while loading.** At the top of `hash.ts`, above the functions we showed, there is a line that says `const PREFIX = 'v1'`. It runs once, when the file is loaded, before any test has begun, and since no function is running at that moment, no function's counter moves. Yet every code this file makes begins with `v1`, and an edit to that line can break hundreds of tests. For such a line the right answer is the large one, everybody who loaded the file, so a tool has to keep both columns and know which of them to read.

**Another process.** Some tests start your program as a command and look at what it prints. The counters then move in the other process, and the test that started it knows nothing about them. Such tests need a note, written by a person, that says which program they start, and 28 of our test files have one.

**One script for everybody.** Tests that run in a browser often load one big prepared script into the page, made of many files. We have 90 test files like that, and we decided that an edit to any part of the script reruns all 90. That is the import answer again, chosen on purpose this time, because a more careful answer was not worth its price there.

**Yesterday.** The record describes a run in the past, so the function you wrote this morning is in no column, and if your edit makes a test take another path, the record still shows the old one. A tool needs a rule for everything that is newer than the record, and the honest rule is usually "if you don't know, run it".

Side by side, then, neither of them wins:

| | Imports | Counters |
| --- | --- | --- |
| Needs a run first | no | yes |
| Can be out of date | no | yes |
| Sees through a build | no | with source maps |
| Sees a program started as a command | no | only with help |
| Knows which function was used | no | yes |

## And did they check anything?

One warning before you go. A test that ran your function is a test that *could* notice your edit, and it doesn't follow that it would, because it may run the function on the way to something else and never look at the result. Of our 33, some are about file names, and others only save a file somewhere and don't care what it is called.

So the record is good at telling you what you can leave out: if a test never ran the function, not even in another process, it won't notice the edit. In the other direction it is weaker, and finding out who is really looking is the subject of [another post](the-missing-line.md).

## Where it stops working

- **When the suite is quick.** If all your tests take 15 seconds, run all of them. Every tool that chooses can choose wrongly, and you would be taking that risk to save 10 seconds.
- **When the edit isn't code.** With a new version of a library, a setting, or a file with data that a test reads, no function has changed, and neither way sees it without extra rules.
- **When tests depend on each other.** If one test passes only because another ran before it, then leaving out the first breaks the second. It isn't the tool's mistake, but you will meet it on the first day.

## Try it

Make a small edit to a function that you know well, and write down how many test files you think can notice. Then ask:

```bash
vitest list --filesOnly --changed HEAD
jest --listTests --onlyChanged
```

If the list is far too long, look for a barrel. Pick one test that goes through it, import from the file directly, commit that, and ask again after your small edit. If the list is too *short*, look at how your packages find each other: open one `package.json` and see whether `exports` or `main` points to source or to something that was built.

You can also find out who really runs the function without any new tool. Put `throw new Error('here')` on its first line and run everything once, and the tests that fail are your 33. If your packages use each other's built copies, build first, or you will repeat our 46. And do take the line out again.

## How this was run

Run on 16 December 2026, on [our repository](https://github.com/Variance-Authority/variance-authority) at `3d51521a3`, with [Vitest](https://vitest.dev) 5.1.0.

- The file is `packages/core/src/format/hash.ts`, and it has more functions than the three in the table. The 46 come from `vitest list --filesOnly --changed HEAD`, and are the same for an edit anywhere in the file.
- "Ran" means in one recorded run of the whole suite, with our own tool, Variance Authority 0.39.0, built from source. We didn't break `fileNameFor` and run all 1,386 files to check that nobody outside the 33 notices. [Selection safety](../selection-safety.md) lists what can make a record like this go wrong.
- With `throw` on the first line, a test that catches errors will not fail, so you may count a few too few.
- We did not run the Jest command. It is from its documentation.
