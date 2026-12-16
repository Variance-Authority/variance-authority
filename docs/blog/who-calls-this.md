# How does a tool know which `ring` you meant?

You put the cursor on `bell.ring()` and the editor jumps to the right method, out of twenty methods called `ring`. How did it know? Nothing in those eleven characters says which one. There are two ways to find out, and a third that refuses to answer. The first reasons about types. The second looks at names and makes a good guess. We changed the name of one variable, and watched the second way connect a doorbell to the wrong class.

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

codegraph says in its own data that such a link is a guess: it stores a confidence beside each one. For the right link and for the wrong one it wrote 0.65, so the number tells you how the link was made, and not whether this one is true. In the third row it found no shared word, and made no link.

## The third way: say nothing

A tool can also keep to what is written down. `import { ring } from './bell.js'` names the file and the function, so a call to that `ring` needs no types and no guess. `bell.ring()` names neither. Our own tool, [Variance Authority](../README.md), works this way, and for the TanStack Query line it found no caller, although there is one. You have to know that "none found" means "none that is written down".

So there are three positions, and each costs something:

| | Needs | Its mistakes |
| --- | --- | --- |
| Types | A compiler, and a project that compiles | Few, as long as the types are true |
| Names | Only the text | Links to the wrong method, and some missing links |
| Only what is written down | Only the text | Missing links |

## From a call to a chain of calls

Even a correct link says only "this *can* call that". People use links in chains: which tests reach this method? We asked codegraph which test files are connected to `onQueryUpdate`, and compared its answer with the 68 test files that ran the method when we recorded the whole suite:

| Steps from the method | Test files connected | Of those, ran it | Share |
| --- | --- | --- | --- |
| 4 | 43 | 33 | 77% |
| 5 | 98 | 52 | 53% |
| 6 | 153 | 68 | 44% |

Go four steps, and 35 of the 68 are missing. Go six, and all are there, with 85 that did not run the method. A wrong guess adds files, and so does a correct link: if a function calls the method inside an `if`, every test that uses the function is connected, whichever side it takes. We did not count how many files came from each.

## Where it stops working

- **Types** stop where the types stop: at `any`, at data from outside, at a method whose name is put together while the program runs, such as `commands[name]()`.
- **Names** stop at `it`, `x`, `item` and `data`, and at a variable named after something else.
- **Types** also stop at an interface. If `bells` is a list of `Bell`, and both classes are a `Bell`, the type leads to the interface and not to one method.
- **No way here** tells you that a call happened. For that the program has to run, and [another post](loaded-or-ran.md) puts a counter inside each function to find out.

## Try it

Choose a method with a common name, such as `close`, `update` or `send`. Ask your editor for its callers, then ask whatever your coding agent uses. Where the two lists differ, look at the names of the variables.

## How this was run

Run on 16 December 2026.

- codegraph 1.6.7. The three small files were new projects with only the code shown, and we read the link and its confidence from its database. The rule is in `src/resolution/name-matcher.ts` at `6b9839f`. It has other rules, which come first, for calls where the class can be found more directly.
- The types come from the TypeScript 5.9 compiler, on the [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`.
- The 68 files are from one recorded run with Variance Authority 0.39.0, built from source.
