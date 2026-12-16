# A call graph and a test record give different answers

Before you edit a method, you want to know what depends on it. [codegraph](https://github.com/colbymchenry/codegraph) answers from a graph of calls that it finds in the source. [Variance Authority](../README.md) answers from a record of which tests ran the method. We ran both on one method in [TanStack Query](https://tanstack.com/query). codegraph found the caller, and Variance Authority did not. Variance Authority listed the 68 test files that ran the method, and no setting of codegraph's walk gave that list. Use the graph to find callers, and the record to choose tests.

## The target: a method called through a list

When a TanStack Query result changes, `Query` tells everyone who is watching:

```ts
this.observers.slice().forEach((observer) => {
  observer.onQueryUpdate()
})
```

The method that runs is `QueryObserver.onQueryUpdate`, in another file. It is five lines long, and it runs whenever a component has to learn about new data.

The call is indirect but not exotic. `observer` is the parameter of a callback, over an array, of a type declared elsewhere. A text search finds the call, along with every other use of the word. A tool that follows only imports finds no link at this line.

## Who calls it?

codegraph built its graph of the repository in about four seconds: 1,274 files, 13,430 nodes, 44,979 edges. One step of the build is called "Linking dynamic dispatch", and it is the step that matters here. `codegraph callers onQueryUpdate` named `#dispatch`, at line 899 of `query.ts`, which is correct.

Variance Authority did not find it. `variance ask uses --name QueryObserver.onQueryUpdate` returned no uses, and suggested TypeScript's own find-references. The [source index](../source-index.md) resolves names through declarations and imports, and it does not infer the type of `observer`. When a link needs a type, it reports nothing.

codegraph joins calls to methods with rules of its own. That is why it can answer here. We did not look for links that its rules get wrong. Variance Authority leaves you without an answer, and you need a second tool to get one.

## Which tests would an edit affect?

`codegraph impact` walks the graph outwards from the method, and you choose how many steps it takes. `variance covering` reads the [execution record](../execution-record.md): during an earlier test run, Variance Authority noted which functions and branches each test ran. The record held 970 tests, in 68 test files, that had run `onQueryUpdate`.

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

The 68 are Variance Authority's own record, so this chart can't show Variance Authority to be wrong. It shows how far the graph's answer is from what ran. No depth gives the 68. At five steps the walk misses 16 files that ran the method, and has already collected 46 that did not. At six it has all of them, along with 85 more. We could pick six only because we had the record to compare with.

This is not a flaw in codegraph's graph. An edge means "this could call that". Each step adds everything that could happen, and a test suite does only some of it, so the estimate grows with each step.

The record is limited the other way. It holds what happened in one run of the tests that exist. If no test covers a caller, the record does not mention it, and the graph does. "No recorded test ran this" does not mean "nothing calls this".

## The same question in words

We also asked both tools, in plain English, how a query tells its observers that data changed. codegraph's `explore` returned 22 KB of source, mostly about `getQueryData` and `setQueryData`, which contain the same words. Variance Authority returned 2.5 KB of names, with `QueryObserver` first. That is one question, and [another post](code-search.md) has one where both missed.

The format differs more than the ranking does. codegraph puts the source in the answer, so an agent can often continue without opening a file. Variance Authority returns names and locations, so the answer is short and reading the code is a second step.

## What codegraph does better

- **It works on a checkout nobody has tested.** There is no suite to run first, and the number of tests does not change what it can say about callers.
- **It follows calls that go through types.** For "who calls this method", use it, or your editor.
- **It sees code that tests do not.** A caller that no test runs is often the one you most need to know about.

Variance Authority needs a recorded run, and a suite worth recording. Recording this one took about 15 seconds, the time of one full run. With those, its list is the tests that did run this code, which is what you want when the next step is to run them.

You can also compare the two answers. The 85 extra files at depth six are connected to the method, and did not run it. We did not go through them, so we can't say how many are places where a test is missing.

## How this was run

Run on 16 December 2026, on an M4 Max with 14 cores and 64 GB that was doing other work at the time.

- codegraph 1.6.7. Variance Authority 0.39.0, built from source.
- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, with [Vitest](https://vitest.dev) 4.1.2. One recording of the whole suite: 188 test files, 4,516 tests passed.
- From codegraph's answer we counted only runtime test files, ending in `.test.ts` or `.test.tsx`. It also listed type tests and other files.
- "Ran the method" means recorded as running it in that one run. We did not check whether any of the 85 extra files could run it under other conditions.
