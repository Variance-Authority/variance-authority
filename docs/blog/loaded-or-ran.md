# Everybody loads it, hardly anybody calls it

[MUI](https://github.com/mui/material-ui), a set of ready-made React components, has a small function called `emphasize`. Give it a light colour and it returns a slightly darker one, give it a dark colour and it returns a slightly lighter one, and thanks to it the little message at the bottom of a page stands out from the page behind it.

Suppose you want to change how it does that. MUI has 452 files of unit tests, and running all of them after every small edit is safe, only you'd rather not wait for tests of things you didn't touch. So which of them should you run? There are several ways to ask, and they don't agree:

| How we asked | Test files |
| --- | --- |
| Which tests are connected to this file by imports? | 187 |
| Which tests run `emphasize`? | 15 |
| Which tests fail when `emphasize` stops working? | 1 |

All three answers are right, and each of them would be a mistake if you took it for one of the others. This post is about where the differences come from, and what each answer is good for.

## Neighbours in one file

`emphasize` lives in a file called `colorManipulator.ts`, together with about twenty other functions that do things to colours. Here are three of them, without their types:

```ts
// colorManipulator.ts, much shortened
export function getContrastRatio(foreground, background) { /* can you read this text? */ }
export function emphasize(color, coefficient = 0.15) {
  return getLuminance(color) > 0.5 ? darken(color, coefficient) : lighten(color, coefficient)
}
export function blend(background, overlay, opacity) { /* one colour seen through another */ }
```

`getContrastRatio` is used wherever a colour gets text on top of it, while `emphasize` is used in a few places, and neither knows anything about the other. They are neighbours because both are about colours, and that is a perfectly good reason to put them into one file.

## Who met whom

You can look for the tests without running anything, because every file says at its top what it needs:

```ts
import { emphasize } from '@mui/system/colorManipulator'
```

So you start at the file you edited, ask who imports it, then who imports those, and go on until you arrive at tests. It works the way you would find everybody who could have caught a cold from one person: you list who they met, and then who those people met. Whoever you reach is connected to your edit, and the rest are not.

This is simple and quick and needs no preparation, and so [Vitest](https://vitest.dev/config/changed) does it with `--changed`, [Jest](https://jestjs.io/docs/cli) does it with `--onlyChanged`, and many build tools do it in one form or another. What it answers is which tests *could reach* this file, and it has no opinion about what they do once they are there. A file is opened whole, so a test that needs `getContrastRatio` is connected to `emphasize` as well, whether it cares or not.

In MUI that is most of the components. A button needs its colours, the colours come from a theme, and the theme is built with the help of `colorManipulator.ts`. So the test of the button is on the list of 187, and so are the tests of the checkbox, the slider and the menu.

### The barrel makes it wider

Then there is a pattern that connects even those who don't need a colour at all. A package often has one file, usually `index.ts`, that passes on all the others:

```ts
// index.ts
export * from './colorManipulator'
export { default as Box } from './Box'
export { default as Stack } from './Stack'
```

It is called a barrel, and it is convenient for people who use the package. But now a test that only wants a `Box` imports `index.ts`, and through it the colours, and in a test run JavaScript really does open all of them and run each from top to bottom. The connection isn't imaginary, because if `colorManipulator.ts` contained a mistake that stops it from loading, the test of the box would fail. It is only that nobody in that test calls `emphasize`, so you can change what it returns as often as you like, and the test of the box can't notice.

## A counter in every door

How could anybody know that a test never called `emphasize`? Reading the code doesn't always tell you, because a call can depend on a value, or on a click. So let the program say it itself, by putting a counter at the beginning of every function before the tests run:

```ts
let loaded = 0, a = 0, b = 0

loaded++                                                  // the file itself
export function getContrastRatio(/* … */) { a++; /* … */ }
export function emphasize(/* … */)        { b++; /* … */ }
```

Nobody has to do this by hand, because a coverage tool adds such counters for you and leaves your own files as they are. Usually it then adds everything up into one number for the whole suite, which is precisely the step we would like to leave out. Instead, you run one test file, write the counters down, set them to zero, and go on to the next. We did that with MUI, and this is what three of its test files say. (The `Box` is the one in `@mui/system`; the other two are in `@mui/material`.)

```text
                             loaded    getContrastRatio    emphasize
Box.test.js                     1              0               0
Button.test.js                  1             60               0
SnackbarContent.test.js         1             70              14
```

That is a record of which test ran what, and if you read it down a column instead of along a row, it answers our question. Here are the columns for the whole suite:

| What | Test files |
| --- | --- |
| Loaded the file | 184 |
| Ran `getContrastRatio` | 174 |
| Ran `alpha`, which makes a colour transparent | 50 |
| Ran `emphasize` | 15 |
| Ran `blend` | 1 |

(It is 184 here and not 187, because three of the connected files skip all their tests in this run.) The first two rows show that the import list isn't a silly answer. If you edit `getContrastRatio`, the counters give you 174 test files, which is nearly everybody who loaded it. But if you edit `emphasize`, 15 files can notice, and if you edit `blend`, a single one can. The others came to this file for something else, or were just passing through.

**An import tells you who could. A counter tells you who did.**

## The list that is too short

So far imports have only given us too many tests, which costs you time. There is an arrangement in which they give you too few, and it is a common one, so it's worth checking whether you have it.

Say you keep two packages in one repository, `colour` and `shop`, and the shop uses the colours the way it would after `npm install`, which is to say through the built copy in `dist/` and not through the source:

```text
packages/shop/test/button.test.js
  → import { darker } from 'colour'
  → package.json of colour says: that is dist/index.js
  → packages/colour/dist/index.js
```

You edit `src/index.js` in `colour`, and the button imports `dist/index.js` from the same package. These are two files with two names, and no import leads from one to the other. What connects them is the build, and the build isn't an import. We made these two packages, with one test in each, changed the source, and asked Vitest which tests were affected:

```text
packages/colour/test/colour.test.js
```

The test of the button isn't there. The walk did its work perfectly, arrived at the edge of what imports can tell, and stopped there without a word. If you then break the button, you'll have a short green list and no reason to doubt it.

MUI has many packages too, and it doesn't fall into this, because its [test settings](https://github.com/mui/material-ui/blob/62a348bf47370d977c2c481c068b0eef353c0226/vitest.shared.mts) contain a table that says "when a test asks for `@mui/system`, give it the source". In our small example it takes one line in the Vitest settings, and with it the button's test appeared on the list:

```js
// vitest.config.js
resolve: { alias: { colour: new URL('./packages/colour/src/index.js', import.meta.url).pathname } }
```

Counters can get across that edge as well, because a build can leave a *source map* next to the built file, which is a table that says "this line came from that line". Whatever is counted in `dist/` can be translated back with it.

## What the counter can't see

It would be a nice end to say that you should use the counters, because they know. Unfortunately they have edges of their own.

**Code that runs while loading.** One file in MUI contains this line, outside of any function:

```js
const defaultTheme = createTheme();
```

It runs once, when the file is loaded, before any test has begun. If you edit that line, and ask the counters which tests ran the function you changed, there is no function to ask about. For such a line the right answer is the large one, everybody who loaded the file, so a tool has to keep both columns and know which of them to read.

**Another process.** Some tests start your program as a command and look at what it prints. The counters then move in the other process, and the test that started it knows nothing about them, unless somebody carries the numbers over or writes a note that says which program this test starts.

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

There was a third number in the table at the beginning. A test that ran your function is a test that *could* notice your edit, and it doesn't follow that it would, because it may run the function on the way to something else and never look at the result.

So we broke `emphasize` in the plainest way, by making it return the colour it was given, and ran everything. Of the 15 test files that run it, one failed, and it was the function's own test. With that change the little message gets the same colour as the page behind it, and its tests still passed, because they are about other things a snackbar has to do: what it says, when it closes, what role it has for a screen reader. That isn't careless, since a colour is easier to check in a picture, and MUI compares pictures in a separate run that we left out.

The same run says something good about the counters: of all the test files that don't run `emphasize`, none failed.

So a record of what ran is good at telling you what you can leave out, and when you have no such record, the import list is the careful choice, as long as nothing of yours meets through `dist/`. In the other direction the record is weaker, and finding out who is really looking is the subject of [another post](the-missing-line.md).

## Where it stops working

- **When the suite is quick.** If all your tests finish while you are still reading your own edit, run all of them. Every tool that chooses can choose wrongly, and MUI itself is close to this line, because the whole run took us about half a minute.
- **When the edit isn't code.** With a new version of a library, a setting, or a file with data that a test reads, no function has changed, and neither way sees it without extra rules.
- **When tests depend on each other.** If one test passes only because another ran before it, then leaving out the first breaks the second. It isn't the tool's mistake, but you will meet it on the first day.

## Try it

Make a small edit to a function that you know well, and write down how many test files you think can notice. Then ask:

```bash
vitest list --filesOnly --changed HEAD
jest --listTests --onlyChanged
```

If the list is far too long, look for a barrel. Pick one test that goes through it, import from the file directly, commit that, and ask again after your small edit. If the list is too *short*, look at how your packages find each other: open one `package.json` and see whether `exports` or `main` points to source or to something that was built.

You can also find out who runs the function without any new tool. Put `throw new Error('here')` on its first line, run everything once, and see what fails. Expect a few too few, because an error can be caught on the way. In MUI 7 test files failed and not 15, since the other 8 call `emphasize` through a careful little function that catches the error and carries on with the colour it had. And do take the line out again.

## How this was run

Run on 24 December 2026, on [MUI](https://github.com/mui/material-ui) at [`62a348bf4`](https://github.com/mui/material-ui/tree/62a348bf47370d977c2c481c068b0eef353c0226), with the [Vitest](https://vitest.dev) 4.1.10 that it uses, on Node 26.13.1.

- We ran the tests that MUI runs in Node, with a simulated browser (`TEST_SCOPE=node`), and not those it runs in real browsers. The half a minute is for eight workers on an Apple M4 Max. 7 of the 452 files skip every test there. Three of those are among the 187, and that is the difference between 187 and 184.
- The 187 come from `vitest list --filesOnly --changed HEAD`, and are the same for an edit anywhere in the file. The counters were put into `colorManipulator.ts` by a small script, in a copy of the repository.
- "Stops working" means that `emphasize` returned its first argument. Another way of breaking it could be noticed by other tests.
- The example with `colour` and `shop` was run with the same Vitest.
- We did not run the Jest command. It is from its documentation.
