# Two detectives and a method called `match`

You put the cursor on `bell.ring()`, and your editor jumps to the right method, out of twenty methods with that name. We are so used to it that it takes a moment to notice how odd this is, because nothing in those eleven characters says which one.

There are two ways to find out without starting the program, and they work like two kinds of detective. The first is slow and wants proof. The second looks at the names and makes a good guess. In this post we watch both of them at work, change the name of one variable to fool the second, and then give them a real case, in which the proof leads to a door with nothing behind it.

## The call that says nothing

```ts
class DoorBell    { ring() {} }
class WeddingBand { ring() {} }

function visit(bells: DoorBell[]) {
  bells.forEach((bell) => { bell.ring() })
}
```

If you search for the text `ring`, you find three lines, and the search doesn't say which two of them belong together. You know it anyway, because you read the line above. Let us do slowly what you did quickly.

## The first detective wants proof

What is `bell`? Nobody wrote its type, but it can be worked out, one step at a time:

```text
bells                    is a list of DoorBell       somebody wrote it
bells.forEach(f)         calls f with each item      the library says so
(bell) => …              is that f
so bell                  is a DoorBell
so bell.ring             is DoorBell.ring
```

This is what the TypeScript compiler does, and your editor asks the compiler. In real code the chain is longer, but every link in it is like these, and nothing is guessed. If one link is missing, the answer is "I don't know", or, in TypeScript, `any`.

The price is that this detective needs all the papers: the types of your whole project, the types of every library, and time to read them.

## The second detective knows people

Now suppose that you have to do it without a compiler, in a few seconds, for a project in a language you have never set up. All you have is the text, and in it `bell.ring()`.

You would look for everything that is called `ring`, and if there is only one, you would take it and be right nearly always. If there are two, you would look at the other word, the one in front of the dot. It says `bell`, and one class is a Door**Bell** while the other is a Wedding**Band**. People name a variable after the thing that is in it, so the doorbell it is.

[codegraph](https://github.com/colbymchenry/codegraph) works in this way. It draws a map of who calls whom, in many languages, and doesn't need a compiler for any of them, which is a remarkable thing to be able to do. It first tries the easy evidence, such as an import, or a type written next to this very name, as in `(bell: DoorBell)`. Here the type is written next to `bells`, the list, and to get from the list to the `bell` you would need the chain from above. When there is no such evidence, it cuts the name of the variable and the names of the classes into words, and counts the words they share.

You can probably see how to fool it. We renamed the variable, and changed nothing else:

| The code | What it does | What codegraph says it calls |
| --- | --- | --- |
| `bells.forEach((bell) => { bell.ring() })` | Rings a doorbell | `DoorBell.ring` |
| `bells.forEach((band) => { band.ring() })` | Rings a doorbell | `WeddingBand.ring` |
| `bells.forEach((it) => { it.ring() })` | Rings a doorbell | Nothing |

It is the same program three times, and the compiler says `DoorBell` every time, because it never looked at the name of the variable. In the second row the names detective was confident about the wrong person, and in the third there was no hint, so it said nothing.

To be fair to it, it knows that it guesses. Beside every link it keeps a number that says how sure it is, and for the right link and for the wrong one it wrote the same 0.65. So the number tells you *how* it found the link. It can't tell you whether this one is true, because if it could, it wouldn't need to guess.

## A case with 28 suspects

[Hono](https://hono.dev) is a small web framework. A request comes in, say `GET /books/42`, and something has to find the function that answers it. That something is called a router, and its method is called `match`.

For a detective, `match` is a terrible name. Every string in JavaScript has a method `match`, the browser has a cache with a method `match`, and Hono has not one router but several, each with its own `match`, because they are good at different things. There are 28 places in Hono's source where somebody calls `.match(`, and the first detective, the compiler, sorted them like this:

| What is called | Places |
| --- | --- |
| `match` of a string, which has nothing to do with routers | 22 |
| `match` of the interface `Router` | 3 |
| `match` of a particular router, `TrieRouter` | 2 |
| `match` of the browser's cache | 1 |

A search for the text gives you 28 lines, of which 5 are about routers. The types did in a moment what would take you a quarter of an hour, and this is exactly what they are good at. But look at the second row.

## The door with nothing behind it

The most important of the 28 is this one, because every request that Hono ever answers goes through it:

```ts
const matchResult = this.router.match(method, path)
```

The compiler's answer is complete and correct: it is the method `match` of `Router`. So we go there:

```ts
export interface Router<T> {
  match(method: string, path: string): Result<T>
}
```

And that is all, because there is no code in it. An *interface* is a promise that whatever calls itself a router will have a method `match`, and it doesn't say who made the promise. The detective has brought us to the right house, and there is nobody inside.

This isn't a mistake in the types. The author of Hono did it on purpose, so that you can put another router in, and it follows that this line can't answer "which `match` runs here?". Somebody else decides it, in another place, by writing `new Hono({ router })`, or by writing nothing and taking the default.

A tool can go on from here by listing everybody who made the promise. Your editor has a command for it, usually called "Go to implementations", and codegraph does it by itself: from this call, it made links to the routers it found, and named four of them.

Hono has more than these four, and the one that we missed most in the list is `RegExpRouter`. Here is how its `match` is written:

```ts
// The other routers
match(method: string, path: string): Result<T> { /* … */ }

// RegExpRouter
match: typeof match<Router<T>, T> = match
```

The others have a method, while this one has a property, and puts a function into it that came from another file. When you call it, you can't tell the difference, but for a tool that looks for methods, there is no method here. And this happens to be the router that Hono tries first, unless you tell it otherwise.

## The witness who was there

There is one witness left who knows for certain, and that is the program. We started a little Hono application, sent it requests, and wrote down which `match` was running:

```text
before any request      the router calls itself   SmartRouter
request 1               SmartRouter.match  →  RegExpRouter.match
after it                the router calls itself   SmartRouter + RegExpRouter   (manager + chosen router)
requests 2 and 3        neither of the two
```

Neither? We had to look at the source to believe it. The first router, `SmartRouter`, is a kind of manager. On the first request it gives the routes to `RegExpRouter` and asks whether it can handle them, and if it can, the manager leaves. The code for leaving is one line:

```ts
this.match = router.match.bind(router)
```

It replaces its own method with the method of the router it has chosen. But which method is that? During the same first request, a moment earlier, `RegExpRouter` did the same trick: it prepared everything it needs, made a small quick function, and put that in the place of its own `match`. So what the manager passes on is already the small function, and from the second request on, both of the methods that we were watching are out of the game. It is a lovely piece of engineering, and quite merciless to anybody who follows it with a finger on the page.

So one line of code, `this.router.match(method, path)`, runs different functions on the first request and on the second. Then we gave Hono a set of routes that `RegExpRouter` refuses, because they can't be put into one regular expression, and the answer was different again, because the manager took `TrieRouter`.

Reading the source explained all of it, afterwards. But reading gave us a list of things that may happen, and only the run said which of them did, and when. **Reading code tells you what a call *can* reach. Only running it tells you what it did reach.** And even running tells you only about this time.

## So who is right?

Each is good at a different question, and each is wrong in its own way:

| | Needs | Good for | Its mistakes |
| --- | --- | --- | --- |
| Types | A project that compiles | Sorting 28 calls into the right boxes | Stops at interfaces and at `any` |
| Names | The text | A quick map of code you don't know | A wrong link that looks like a right one, and a missing one that you don't see |
| A run | A program that starts, and something to ask it | What really happened | Knows nothing about what didn't happen |

You can also refuse to guess. A tool can report only what is written down: `import { ring } from './bell.js'` names the file and the function, and a call to that `ring` needs no detective. Our own tool, [Variance Authority](../README.md), does this when it reads code, and leaves the rest to its record of what ran. So it makes no wrong links of this kind, and it keeps this excellent record partly by saying nothing at all about `bell.ring()`, which helps you little if that was your question.

The mistakes matter more when a tool puts links together in a chain. "Who calls this?" is one link, while "what can break if I change this?" is ten links, one after another, and if each of them is right nine times out of ten, then a chain of ten is right about one time in three. So the longer the chain, the more you want to know how each link was made.

## Where it stops working

- **`any` and data from outside.** `JSON.parse` returns `any`, and from there on the types have nothing to say. They are also only as true as the person who wrote them, since `thing as DoorBell` makes a doorbell out of everything.
- **A name that is put together.** `commands[name]()` calls a function whose name exists only while the program runs.
- **`it`, `x`, `item`, `data`.** If a tool works with names, a good name in your code helps the tool and a lazy one blinds it. It is a strange new reason to choose names well.
- **One run.** Our application had a few simple routes, and it never used `LinearRouter` or `PatternRouter`. They aren't dead, we only didn't need them.

## Try it

Choose a method with a common name in your project, such as `close`, `update`, `send` or `match`. Count how often the text occurs, ask your editor for "Find all references" and count again, and then ask whatever your coding agent uses, and compare the three lists. Where they differ, go there and look. It will be a name that says too little, an interface, or a function that somebody put into a property.

Then put the cursor on a call to an interface, and try "Go to implementations". Is the one you know from your own experience in the list?

[Another post](loaded-or-ran.md) shows how a tool can write down what ran, for every test.

## How this was run

Run on 16 December 2026, on [Hono](https://github.com/honojs/hono) at `aa9467bc`.

- The 28 calls are all in `src/`, without tests. We asked the TypeScript 5.9 compiler for the declaration of each.
- codegraph 1.6.7 read Hono in about three seconds. We read its links and their confidence from its database. For the line with `this.router.match` it first made a link to the interface, with 0.85, and then the four to the routers: `LinearRouter`, `PatternRouter`, `SmartRouter` and `TrieRouter`. The two calls to `TrieRouter` it found directly, and correctly.
- The doorbell and its two other versions were three new projects with only the code shown.
- The rule about shared words is in codegraph's `src/resolution/name-matcher.ts`, which we read at `6b9839f`.
- To watch the routers, we wrapped the `match` of each in a function that prints its name, and sent three requests. Hono's default is a `SmartRouter` with `RegExpRouter` first and `TrieRouter` second.
