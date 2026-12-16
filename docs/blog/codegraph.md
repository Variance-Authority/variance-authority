# A call graph and a test record give different answers

Before you edit a method, you want to know what depends on it. [codegraph](https://github.com/colbymchenry/codegraph) answers from a graph of calls it finds in the source. [Variance Authority](../README.md) answers from a record of which tests ran the method. We asked both about one method in TanStack Query. The graph found a caller that variance could not find, and the record settled a question that the graph could only bound.

## The target: a method called through a list

When a TanStack Query result changes, `Query` tells everyone who is watching:

```ts
this.observers.slice().forEach((observer) => {
  observer.onQueryUpdate()
})
```

The method that runs is `QueryObserver.onQueryUpdate`, in another file. It is five lines long, and most of the library's visible behaviour passes through it.

It is a good target because the call is indirect but not exotic. `observer` is the parameter of a callback, over an array, of a type declared elsewhere. A text search finds the call, along with every other use of the word. A tool that follows only imports finds no link at this line.

## Who calls it?

codegraph built its graph of the repository in about four seconds: 1,274 files, 13,430 nodes, 44,979 edges. One step of the build is called "Linking dynamic dispatch", and it is the step that matters here. `codegraph callers onQueryUpdate` named `#dispatch`, at line 899 of `query.ts`, which is correct.

variance did not find it. `variance ask uses --name QueryObserver.onQueryUpdate` returned no uses, and suggested TypeScript's own find-references. That is the [source index](../source-index.md) working as designed: it resolves names through declarations and imports, and it does not infer the type of `observer`. When the link needs a type, it declines to guess.

Both choices have a cost. codegraph joins calls to methods with rules of its own, so it can answer here, and a rule can also join two things that never meet. variance leaves the question to the compiler, so you need a second tool to get the answer.

## What would an edit affect?

For this question each tool uses a different source of facts.

`codegraph impact` walks the graph outwards from the method. You choose how many steps it takes. `variance covering` reads the [execution record](../execution-record.md): during an earlier test run, variance noted which functions and branches each test ran. The record held 970 tests in 68 test files that had run `onQueryUpdate`.

Here are the test files that `impact` returned at each depth, compared with those 68:

| Depth | Test files | Ran the method | Did not run it | Missed |
| --- | --- | --- | --- | --- |
| 3 | 3 | 2 | 1 | 66 |
| 4 | 43 | 33 | 10 | 35 |
| 5 | 98 | 52 | 46 | 16 |
| 6 | 153 | 68 | 85 | 0 |
| 10 | 160 | 68 | 92 | 0 |

```mermaid
xychart-beta horizontal
  accTitle: Test files named for onQueryUpdate, by the record and by impact at four depths
  x-axis ["the record", "impact, depth 4", "impact, depth 5", "impact, depth 6", "impact, depth 10"]
  y-axis "test files" 0 --> 170
  bar [68, 0, 0, 0, 0]
  bar [0, 43, 98, 153, 160]
  bar [0, 0, 0, 0, 0]
  bar [0, 0, 0, 0, 0]
```

No depth gives the 68. At five steps the walk misses 16 files that ran the method, and has already collected 46 that did not. At six it has all of them, along with 85 more. We could pick six only because we had the record to compare with.

This is not a flaw in codegraph's graph. An edge means "this could call that". Each step adds everything that could happen, and a test suite does only some of it. A walk over possible calls is an upper estimate, and it gets looser with each step.

The record is limited the other way. It holds what happened, in the tests that ran, on the day they ran. If no test covers a caller, the record does not mention it, and the graph does. "No recorded test ran this" is not "nothing calls this".

## The same question in words

We also asked both tools, in plain English, how a query tells its observers that data changed. codegraph's `explore` returned 22 KB of source, mostly about `getQueryData` and `setQueryData`, which contain the same words. variance returned 2.5 KB of names, with `QueryObserver` first.

Do not read much into that one. On variance's own repository, the same kind of question has gone the other way, and codegraph came closer to the right owner. The format is the more lasting difference. codegraph puts the source in the answer, so an agent can often continue without opening a file. variance returns names and locations, so the answer is short and reading the code is a second step.

## What codegraph does better

- **It works on a checkout nobody has tested.** There is no suite to run first. A repository with few tests gets a full answer.
- **It follows calls that go through types.** For "who calls this method", use it, or your editor.
- **It sees code that tests do not.** An uncovered caller is often the one you most need to know about.

variance is the better fit when the next step is to run tests, because its answer is a list of tests that did run this code. That needs a recorded run, and a suite worth recording.

The two answers also work well together. Code that is in the graph's answer and missing from the record is a short list of places where your edit matters and nothing checks it.

## How this was run

Run on 16 December 2026. The machine: M4 Max, 14 cores, 64 GB. The machine was doing other work at the time.

- codegraph 1.6.7. variance 0.39.0, built from source.
- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, with Vitest 4.1.2. One recording of the whole suite: 188 test files, 4,516 tests passed.
- From codegraph's answer we counted only runtime test files, ending in `.test.ts` or `.test.tsx`. It also listed type tests and other files.
- "Ran the method" means recorded as running it in that one run. We did not check whether any of the 85 extra files could run it under other conditions.
