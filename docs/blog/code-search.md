# Five searches for code you cannot name

Every search tool is good at finding a word you already have. The hard case is the first minute in an unfamiliar codebase, when you know what the program does and not what anybody called it. We took one behaviour and looked for it with ripgrep, ast-grep, codegraph, TraceDecay and [Variance Authority](../README.md). None of the five put the right file first. How each one missed says more about search than a winner would have.

## The target: coming back to the tab

If you have used TanStack Query, you have seen this: switch to another tab, come back, and the data refreshes. Where is the code that does it?

The answer is `focusManager.ts`. It listens for the browser's `visibilitychange` event and tells subscribers that the window has focus. The target is fair, because the file is small, well named and documented. It is hard, because a newcomer would say *tab*, *come back* or *return*, and the file says *focus* and *visibility*.

## Five attempts

**ripgrep** does what you type. `rg "comes back"` found three comments in other packages. `rg focus` found the file, in a long list of other files that mention focus. `rg visibilitychange` goes almost straight there, and to type that you must already know how browsers report a tab switch. With ripgrep, the knowledge is yours, and the tool is fast enough that guessing is cheap.

**ast-grep** searches for the shape of code. We asked for every event listener:

```bash
ast-grep -p '$O.addEventListener($E, $$$)' -l ts packages/query-core/src
```

It returned exactly four places, and one is the answer. This was the best result of the five, and look at what it took: somebody had to reason that a tab switch must arrive as a browser event, so there must be a listener. The pattern expresses that thought with no false matches from comments or strings. The thought still had to come first.

**codegraph** and **TraceDecay** both accept words and rank what they find. codegraph returned functions called `refetch`. TraceDecay returned titles of tests about other things. Both matched the strongest word in our question, which was the word for the effect, not for the cause.

**variance** made the same kind of mistake. `variance ask search` put `QueryClientProvider` first, because its documentation comment mentions focus. That is one import away from the answer, and it is not the answer.

## Why ranked search missed

Our question and the file have almost no words in common. A search over words can rank only the overlap, and here the overlap was misleading: *refetch* appears everywhere except in the file we wanted.

Three approaches exist to this problem, and none of them is free.

**Embeddings** place texts by meaning, so *tab* and *visibility* can end up near each other. Cursor trained its own model on the searches that agents make, and [reports](https://cursor.com/blog/semsearch) a 12.5% average improvement in its offline evaluation, with the best results when semantic search and grep are used together. The cost is an index that must be computed for every chunk of code and kept current. Their [post on indexing](https://cursor.com/blog/secure-codebase-indexing) describes how they avoid repeating that work.

**Better word search** accepts the limit and makes the rest very fast. [Zoekt](https://github.com/sourcegraph/zoekt/blob/main/doc/design.md) stores the position of every three-letter sequence, so it can search many repositories without opening files, and it ranks a match on a symbol's definition above a match in a comment. It would not find our file from *tab* either.

**Let the agent translate.** A language model knows that browsers report a tab switch through `visibilitychange`. It tries that word, then *focus*, and reads what it finds. That is often enough, with nothing more than ripgrep. The cost is measured in turns: each wrong guess is a round trip, with results that somebody has to read.

## Where variance fits

variance takes the third approach, and tries to make each turn smaller. It has a word search, like the others. The part we use most is what comes after you have one name.

`variance ask uses --name focusManager` lists the eight files that import it, and separately marks twelve more places that may use it through another path. `variance ask grep` searches text too, and orders matches by import distance from the file where you are working, so nearby code comes first.

Neither helps you find the first name. On this target, our search was no better than the others.

## What the other tools do better

- **ripgrep** needs no index, works on any file type, and behaves the same in every repository you will ever open.
- **ast-grep** was the only one to return four results and have the answer among them. It can also rewrite what it finds, which variance does not do.
- **codegraph and TraceDecay** return source code along with the match, which saves a step.
- **Embedding search** is built for exactly the gap that stopped us here. We did not run one for this post, so we can't say whether it would have closed it.

If you take one habit from this, take the one that worked: before you search for the feature, ask which event, request or call must be behind it, and search for that.

## How this was run

Run on 16 December 2026. The machine: M4 Max, 14 cores, 64 GB.

- ast-grep 0.51.4, codegraph 1.6.7, TraceDecay 0.0.74, variance 0.39.0 built from source, and ripgrep.
- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`.
- One question, phrased by us, about one file. Another question would give another order. Statements about Zoekt and Cursor come from their own pages, not from our runs.
