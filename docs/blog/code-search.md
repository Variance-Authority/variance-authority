# Five searches for code you cannot name

Search tools are good at finding a word you already have. In an unfamiliar codebase you often know what the program does, and not what anybody called it. We took one behaviour of TanStack Query and looked for it with ripgrep, ast-grep, codegraph, TraceDecay and [Variance Authority](../README.md) (`variance` from here on). None of the three tools that accept a plain question returned the right file. A pattern in ast-grep did, after we had worked out what to ask for. This post is about why, and about what to try first.

## The target: coming back to the tab

Switch to another tab, come back, and TanStack Query refreshes the data on the page. Where is the code that notices?

The answer is `focusManager.ts`. It listens for the browser's `visibilitychange` event and tells subscribers that the window has focus. The file is small, well named and documented. The difficulty is that a newcomer says *tab* or *come back*, and the file says *focus* and *visibility*.

We gave the tools that accept a question this one:

> refetch when the user comes back to the tab

## Three tools that accept a question

| Tool | What came first |
| --- | --- |
| codegraph `explore` | `refetch` in two packages, then `refetchQueries`: 109 symbols in 7 files |
| TraceDecay | Titles of tests about other behaviour |
| `variance ask search` | `QueryClientProvider` |

codegraph matched the strongest word in the question. *Refetch* is the effect we described, and `focusManager.ts` never uses the word, because it only reports focus and lets others decide what to do.

variance made a similar mistake. The comment on `QueryClientProvider` says that it keeps "refetching as needed when the app regains focus or comes back online". It matched *refetching* and *comes back*. The component is connected to the answer, and it is not the answer.

Apart from small words like *the* and *to*, the question and the file have almost nothing in common. A search that ranks by shared words can rank only what is shared, and here that was misleading.

## Two tools that need an idea first

**ripgrep** finds the words you type:

| Pattern | Files in `packages/*/src` |
| --- | --- |
| `comes back` | 3, none of them the answer |
| `focus` | 29, including the answer |
| `visibilitychange` | 6: the answer, and tests |

The third search is the good one, and to type it you must already know how browsers report a tab switch.

**ast-grep** searches for the shape of code. We asked for every event listener in the core package:

```bash
ast-grep -p '$O.addEventListener($E, $$$)' -l ts packages/query-core/src
```

It returned four places, and one is the answer. This was the best result of the five. It came from a chain of reasoning: a tab switch must arrive as a browser event, so somewhere there is a listener. The pattern expresses that without knowing the name of the event, and comments and strings do not match it.

## Closing the gap between the words

There are three known ways to do it.

**Embeddings** place texts by meaning, so *tab* and *visibility* can end up near each other. Cursor trained its own model on the searches that agents make. It [reports](https://cursor.com/blog/semsearch) that agents answered questions about a codebase 12.5% more accurately on average when they had semantic search, and that the best results came from using it together with grep. The cost is an index that must be computed for every chunk of code and kept current. Their [post on indexing](https://cursor.com/blog/secure-codebase-indexing) describes how they avoid repeating that work.

**Faster word search** makes wrong guesses cheap. [Zoekt](https://github.com/sourcegraph/zoekt/blob/main/doc/design.md) stores the position of every three-letter sequence, so it can search many repositories without reading every file, and it ranks a match on a symbol's definition above a match in a comment. From its design we would not expect it to find this file from *tab*. We did not run it.

**Let the agent translate.** A language model has read about `visibilitychange`. It can try that word, then *focus*, and read what comes back, with nothing more than ripgrep. Each wrong guess costs a turn, and the results have to be read.

## Where variance fits

variance takes the third approach, and tries to make each turn smaller. Its useful part begins after you have one name.

`variance ask uses --name focusManager` lists the eight files that import it, and separately marks twelve more places that may use it through another path. `variance ask grep` searches text, and orders matches by import distance from the file where you are working, so nearby code comes first.

Neither helps you find the first name.

| What you have | What to try |
| --- | --- |
| The name, or a string from the screen | ripgrep |
| An idea of what the code must do | ast-grep |
| One name, and a need for its neighbours | `variance ask uses`, or `codegraph callers` |
| Only a description | an agent that can guess words, or semantic search |

## What the other tools do better

- **ripgrep** needs no index and works on any text file in any repository.
- **ast-grep** can also rewrite what it finds, which variance does not do.
- **codegraph and TraceDecay** return source code along with the match, which saves a step.
- **Embedding search** is built for exactly the gap in this post. We did not run one, so we can't say whether it would have found the file.

Before you search for a feature, ask which event, request or call must be behind it, and search for that.

## How this was run

Run on 16 December 2026.

- ripgrep 15.2.0, ast-grep 0.51.4, codegraph 1.6.7, TraceDecay 0.0.74, and variance 0.39.0 built from source.
- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`. The ripgrep counts ignore case.
- One question, phrased by us, about one file. We did not try other phrasings, which would give another order. Statements about Zoekt and Cursor come from their own pages, not from our runs.
