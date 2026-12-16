# How does a tool know which `ring` you meant?

You put the cursor on `bell.ring()` and the editor jumps to the right method, out of twenty methods called `ring`. How did it know? Nothing in those eleven characters says which one. There are two ways to find out. One of them reasons about types, and the other looks at names and makes a good guess. We changed the name of one variable, and watched the second way connect a doorbell to a wedding ring.

## The call that says nothing

```ts
class DoorBell    { ring() {} }
class WeddingBand { ring() {} }

function visit(bells: DoorBell[]) {
  bells.forEach((bell) => { bell.ring() })
}
```

A text search for `ring` finds three lines, and doesn't say which belong together. You know the answer, because you read the line above. Let us do slowly what you did quickly.

## The first way: follow the types

What is `bell`? Nobody wrote its type. But it can be worked out, one step at a time:

```text
bells                    is a list of DoorBell       somebody wrote it
bells.forEach(f)         calls f with each item      the library says so
(bell) => …              is that f
so bell                  is a DoorBell
so bell.ring             is DoorBell.ring
```

This is what the TypeScript compiler does, and your editor asks the compiler. In real code the chain is longer, and each link is like these. [TanStack Query](https://tanstack.com/query) tells everyone who is watching a query with this line:

```ts
this.observers.slice().forEach((observer) => {
  observer.onQueryUpdate()
})
```

We asked the compiler about each part. `this.observers` is an array of `QueryObserver`. `slice()` returns an array of the same. `forEach` passes one item. So `observer` is a `QueryObserver`, and the method is at line 828 of another file.

The answer is exact. The price is that the compiler needs everything: the types of the whole project, the libraries installed, and time to read them.

## The second way: look at the names

[codegraph](https://github.com/colbymchenry/codegraph) draws a map of who calls whom, for many languages, without a compiler for any of them. It read TanStack Query in about four seconds, and it found this call correctly. How, with no types?

Its source explains it. For `observer.onQueryUpdate()` it collects every method with that name. In this project there is exactly one. If there is one candidate, take it.

And when there are several? Then compare words. Split the variable's name and the class's name into words, and count the ones they share. `bell` has one word in common with `DoorBell`, and none with `WeddingBand`. The doorbell wins.

People do name variables after their types, so this works surprisingly often. But it is a guess, and you can see where it must fail. We renamed the variable and changed nothing else:

| The code | What it does | What codegraph says it calls |
| --- | --- | --- |
| `bells.forEach((bell) => { bell.ring() })` | Rings a doorbell | `DoorBell.ring` |
| `bells.forEach((band) => { band.ring() })` | Rings a doorbell | `WeddingBand.ring` |
| `bells.forEach((it) => { it.ring() })` | Rings a doorbell | Nothing |

The program is the same in all three rows. The compiler would say `DoorBell` every time.

codegraph does not hide this. It stores a confidence beside each link, and for both of these it wrote 0.65. The third row is a good sign as well: with no shared word, it made no link and did not choose at random.

## The third way: say nothing

Our own tool, [Variance Authority](../README.md), follows imports and declarations, and doesn't work out types. For the TanStack Query line it found no caller. It doesn't guess, so it isn't wrong, and you don't have your answer either.

So there are three positions, and each costs something:

| | Needs | Its mistakes |
| --- | --- | --- |
| Types | A compiler, and a project that compiles | Few, as long as the types are true |
| Names | Only the text | Confident links to the wrong method |
| Only what is written down | Only the text | Missing links |

## One step is a fact, six steps are a rumour

A link means "this could call that". Put links together, and the uncertainty grows with each step. We asked codegraph which test files are connected to `onQueryUpdate`, and compared its answer with the 68 test files that ran the method when we recorded the whole suite:

| Steps from the method | Test files connected | Of those, ran it |
| --- | --- | --- |
| 4 | 43 | 33 |
| 5 | 98 | 52 |
| 6 | 153 | 68 |

At six steps it has found all 68, along with 85 that did not run it. No number of steps gives exactly 68. The map shows every road, and a test drives along one of them.

## Where it stops working

- **Types** stop where the types stop: at `any`, at data from outside, at a method whose name is put together while the program runs, such as `commands[name]()`.
- **Names** stop at `it`, `x`, `item` and `data`, and at a variable named after something else.
- **Both** show what *could* be called. Whether it was called is a question for a running program, and [another post](loaded-or-ran.md) puts a counter in the door to find out.

## Try it

Choose a method with a common name, such as `close`, `update` or `send`. Ask your editor for its callers, then ask whatever your coding agent uses. Where the two lists differ, look at the names of the variables.

## How this was run

Run on 16 December 2026.

- codegraph 1.6.7. The three small files were new projects with only the code shown, and we read the link and its confidence from its database. The rule is in `src/resolution/name-matcher.ts` at `6b9839f`. It has other rules, which come first, for calls where the class can be found more directly.
- The types come from the TypeScript 5.9 compiler, on the [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`.
- The 68 files are from one recorded run with Variance Authority 0.39.0, built from source.
