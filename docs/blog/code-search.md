# Five searches for code you cannot name

Search tools are good at finding a word you already have. In an unfamiliar codebase you often know what the program does, and not what anybody called it. We took one behaviour of [TanStack Query](https://tanstack.com/query) and looked for it with [ripgrep](https://github.com/BurntSushi/ripgrep), [ast-grep](https://ast-grep.github.io), [codegraph](https://github.com/colbymchenry/codegraph), [TraceDecay](https://github.com/ScriptedAlchemy/tracedecay) and [Variance Authority](../README.md). None of the three tools that accept a plain question returned the right file, though TraceDecay returned a test of it. ripgrep and ast-grep found the file once we had worked out what to ask for. What worked was to ask which browser event must be behind the behaviour, and to search for that. This post is about why.

## The target: coming back to the tab

Switch to another tab, come back, and TanStack Query refreshes the data on the page. Where is the code that notices?

The answer is `focusManager.ts`. It listens for the browser's `visibilitychange` event and tells subscribers that the window has focus. The file is small, well named and documented. The difficulty is that a newcomer says *tab* or *come back*, and the file says *focus* and *visibility*.

We gave the tools that accept a question this one:

> refetch when the user comes back to the tab

## Three tools that accept a question

The right file was in none of the three answers, and we read each to the end, not only its first lines:

| Tool | What it returned |
| --- | --- |
| codegraph `explore` | `refetch` in two packages, then `refetchQueries`: 109 symbols in 7 files |
| TraceDecay | Three tests: one type test of `focusManager`, and two about error boundaries |
| `variance ask search` | One component, `QueryClientProvider` |

codegraph seems to have matched the strongest word in the question. *Refetch* is the effect we described, and `focusManager.ts` never uses the word, because it only reports focus and lets others decide what to do.

TraceDecay came closest. The type test is called "should be callable with no argument to fall back to the default check", and an agent that opened it would be one import away from the answer. The word the two have in common is *back*, in "fall back", so we would call this luck.

Variance Authority made a similar mistake to codegraph's. The comment on `QueryClientProvider` says that it keeps "refetching as needed when the app regains focus or comes back online". It seems to have matched *refetching* and *comes back*. The component is connected to the answer, and it is not the answer.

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

It returned four places in three files, and one is the answer. (`-l ts` leaves out the tests, which are `.tsx` files.) ripgrep's `visibilitychange` did as well or better, over more packages, because its only file that is not a test is the answer. The difference is what you must know first. The pattern came from a chain of reasoning: a tab switch must arrive as a browser event, so somewhere there is a listener. It works without the name of the event, and comments and strings do not match it. A ripgrep search for `addEventListener` expresses the same idea, and in the same folder it lists the same three files and five test files.

## Let the agent translate

What bridges the gap here is somebody who knows both vocabularies. A language model has read about `visibilitychange`. It can try that word, then *focus*, and read what comes back, with nothing more than ripgrep. Each wrong guess costs a turn, and the results have to be read.

We did not test an agent on this question. TanStack Query is well known, so a model may remember the name of the file, and the test would show its memory and not its search. Your own code is the fair test.

## Where Variance Authority fits

Variance Authority did not find the first name here. It is useful after you have one.

`variance ask uses --name focusManager` lists the eight files that import it, and separately marks twelve more places that may use it through another path. `codegraph callers focusManager` lists nine.

| What you have | What to try |
| --- | --- |
| The name, or a string from the screen | ripgrep |
| An idea of what the code must do | ast-grep |
| One name, and a need for its neighbours | `variance ask uses`, or `codegraph callers` |
| Only a description | an agent that can guess words |

## What the other tools do better

- **ripgrep** needs no index and works on any text file in any repository.
- **ast-grep** can also rewrite what it finds, which Variance Authority does not do.
- **codegraph** returns source code along with the match, which saves a step. **TraceDecay** got closest to the file from the question alone.

Before you search for a feature, ask which event, request or call must be behind it, and search for that.

## How this was run

Run on 16 December 2026.

- ripgrep 15.2.0, ast-grep 0.51.4, codegraph 1.6.7, TraceDecay 0.0.74, and Variance Authority 0.39.0 built from source.
- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`. The ripgrep counts ignore case.
- One question, phrased by us, about one file. We did not try other phrasings, which may give other results. As we ran them, all five tools match words or code. TraceDecay's documentation mentions optional embeddings, for search by meaning, and we did not try them.
