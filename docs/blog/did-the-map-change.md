# The map was right this morning

Many tools draw a map of your code, so that you, or a coding agent, can ask "who uses this function?" and get an answer without reading everything. It is a fine arrangement with one weakness, which is that you keep editing, and the map was drawn earlier.

We asked two such tools, [SpannerCG](https://github.com/cloudspannerecosystem/spannercg) from Google and our own [Variance](../README.md), the same question before and after an edit. From the command line, both gave us an old answer the first time, ours included. Through the servers that coding agents use, one read our edits first, and the other gave the old answer with a warning. In this post we look at where an old answer comes from, and at what it takes to repair a map without drawing it again, which turns out to be harder than it sounds, for a reason that is hiding in the files you didn't touch.

## An ordinary morning with ky

[ky](https://github.com/sindresorhus/ky) is a small library for HTTP requests, and it has a helper that checks a number:

```ts
// source/utils/is.ts, line 8
export const isNonNegativeNumber = (value: unknown): value is number => …
```

Three files use it, and both tools found all three:

| File | Lines | In the function |
| --- | --- | --- |
| `core/Ky.ts` | 235 and 692 | `validateTimeoutOption` and `#calculateDelay` |
| `errors/ForceRetryError.ts` | 25 | the constructor |
| `utils/normalize.ts` | 69 | `normalizeRetryOptions` |

The line numbers come from Variance and the function names from SpannerCG, so each gives the half that the other leaves out.

Then we did what people do on an ordinary morning. We stopped using the helper in `ForceRetryError.ts`, and started using it in `delay.ts`. We also moved it to a file of its own, `number.ts`, leaving one line behind in `is.ts`, so that nobody has to change their imports:

```ts
export {isNonNegativeNumber} from './number.js';
```

That made four files, with nothing committed, and we asked both tools again from the command line. Both gave the answer from before. They still listed `ForceRetryError.ts`, and neither had heard of `delay.ts`.

Nothing is broken here. A map answers quickly *because* it doesn't read your code when you ask. It read it earlier.

## Whose copy was it?

So behind every answer there is a second question, which is whose copy of the code it came from. There are three usual places to keep a map:

| Where the map is | What it knows | What it costs |
| --- | --- | --- |
| One for the whole team | The last commit that somebody indexed | Read once, for everybody |
| One on each laptop | Your files, as of the last time you updated it | Everybody reads everything |
| A shared one, with your edits laid over it | Both | You read only what you changed |

SpannerCG, which grew out of the [codegraph](https://github.com/colbymchenry/codegraph) of an [earlier post](who-calls-this.md), is built around the first. A team keeps one graph in a Spanner database, and its guide [says plainly](https://github.com/cloudspannerecosystem/spannercg/blob/e647ecc3732369f3ac5bdcbfcb592a780374b997/using-spannercg.md#L160) that your uncommitted changes are not in it. It also keeps a copy on the laptop while it builds the graph, and that copy is the one we asked. We didn't try the shared graph itself.

The third row looks like the best of both. You take the big map, read the four files you edited, and replace what the map says about those four. It sounds almost too easy, so we built a toy to find out whether it is.

## Redraw four files, and lose two users

What we built was a toy map, which keeps one page for each file. When a file uses the helper, its page holds a finished link, "this use leads to that line". Then we did the obvious thing, which was to read the four edited files again and leave the other pages alone.

```text
delay.ts        line 14          → number.ts, line 1     read again
Ky.ts           lines 235, 692   → is.ts, line 8         an old page
normalize.ts    line 69          → is.ts, line 8         an old page
```

Now ask who uses the function in `number.ts`, and the toy answers that it is `delay.ts`, and nobody else. The other two files use it as well, but their links lead to line 8 of `is.ts`, where there is no function any more.

Look at which pages are wrong. They belong to `Ky.ts` and `normalize.ts`, **the two files we never touched**. We edited `is.ts`, and links that start in other files stopped being true.

That is the whole difficulty. The text of a file changes only when you edit that file, but a link has two ends, and it can change when you edit either one, or something between them.

## Write down less

The mistake of our toy was that it had written down a conclusion. What if it wrote down only what each file says about itself?

```text
Ky.ts          takes the name from is.ts, uses it on lines 235 and 692
normalize.ts   takes the name from is.ts, uses it on line 69
delay.ts       takes the name from is.ts, uses it on line 14
is.ts          passes the name on from number.ts
number.ts      declares the name on line 1
```

Every line here can be written by looking at one file with all the others hidden. So when you edit four files, four pages change, and what the other files say is still true. To answer a question you follow the lines, from `Ky.ts` to `is.ts`, and from there to `number.ts`. With these pages, the toy found all three users after reading the same four files.

You pay for it when you ask, because now there is a little walk to do, and in return nobody has to work out which old conclusions your edit has spoiled.

There is another honest way, which is to keep the finished links, and when an edit touches a name, to work out the links of that name again, in all files. Then asking stays quick, and the work moves to the update. Both ways are in use, and as it happens, our two tools took one each. If you want to see the first one carried all the way, the paper on [stack graphs](https://arxiv.org/abs/2211.01224) describes it for code navigation on GitHub.

## And how did the real ones do?

We told both tools to update, and both then gave the right answer, all three users of the moved function.

**SpannerCG** keeps finished links and repairs them. It read the four files, and then went further. We looked into its database before and after, and found five links that start in `Ky.ts` and `normalize.ts`, the files we never touched. They used to lead to line 8 of `is.ts`, and now they lead to line 1 of `number.ts`. That repair is exactly the step that our toy was missing.

**Variance** keeps, for each file, which file its imports lead to, and follows a name that was passed on when you ask. It read the four files and nothing else. We also tried a shared map with edits laid over it, by making a second checkout of ky beside the first, with the edits in it. It started from the map of the first one, read 4 files out of 100, and answered for its own copy, while the first checkout went on answering for the old code.

A coding agent can also ask in another way. Both tools come with a server that stays running and answers agents over a protocol called MCP, and such a server can do more. SpannerCG's server watches your files. It answered at once from the old map, warned that some files had changed since, and then updated the map by itself. Variance's server first read the edited files and then answered, which took about a third of a second for that first answer, and a few thousandths for the ones after it. So one server is quick and tells you to be careful, and the other lets you wait a moment.

| | SpannerCG | Variance |
| --- | --- | --- |
| Who uses the helper? | The functions that call it, and the files that import it | The files and the lines |
| Who calls the private method `#calculateDelay`? | `#calculateRetryDelay`, which is right | It said that no file declares such a method, which is wrong |
| After the edit, from the command line | The old answer, with no warning beside it. Another command, `status`, counts the changed files | The old answer, and a line saying that it may miss later changes |
| After the edit, through the server for agents | The old answer, with a warning that names one of the edited files. Right when we asked again after three seconds | Right the first time |
| After an update | Right | Right |

On the command line, Variance prints its warning every time, also when nothing has changed, and a warning that is always there is soon not read, so it is only a little better than none.

The wrong answer about the private method is ours as well, and it is a gap in Variance. In a small class that we wrote to check, it found a method marked `private`, and missed one whose name starts with `#`.

There is also a difference that is not a gap. From the source code, SpannerCG draws *calls*, from function to function, beside the imports. Variance draws only *imports* from it, from file to file, with the lines that use them. It can add calls, but it takes them from tests that ran, and we recorded no tests of ky. If your question is "what happens when this runs?", you need the calls. If it is "who could break if I change this?", the imports are often enough, and there is less to go wrong.

## Where it stops working

**Some facts don't fit on one page.** In `job.run()`, which `run` is it? That depends on the type of `job`, which may come from a function in another file, which got it from a third, and no page written with the other files hidden can hold the answer. You can [guess from the names](who-calls-this.md), or let a compiler look at everything. A compiler's link is a finished link, though, and after an edit it is the compiler that has to make it again.

**Some edits touch every page.** Change the setting that says where imports are looked up, and any import in the project may lead somewhere else, though not one source file has changed. A new file, or a deleted one, does the same on a smaller scale, because an import that led to one place may now lead to another.

**The update has to happen.** Pages that are cheap to replace are still old until somebody replaces them. Both servers did it by themselves, and neither tool did it when we asked our question from the command line.

## Try it

You can see how old a shared answer may be with git alone. You need to know which commit the map was made from. Here it is the main branch as you last fetched it, `origin/main`, and if your map was made from another commit, put that one in its place. The first command lists the files that differ between that commit and your folder, whoever changed them. The second lists the new files that git doesn't follow yet:

```bash
git diff --name-only origin/main
git ls-files --others --exclude-standard
```

An answer from that map is in doubt for these files, and also for every link that *leads* into them. To see the second group, take a function that you moved this week, and list the files that mention it, the new ones too:

```bash
git grep --untracked -lw isNonNegativeNumber
```

In our checkout of ky that gives five files: the three that use the function, the one that passes it on, and the one that declares it. Now ask your tool who uses the function. If a file is missing from its answer, open that file and see why. Git finds the word, also in a comment, so a missing file is a question and not yet a mistake.

If a coding agent uses the map for you, ask it the same thing right after an edit. It is a good moment to learn whose copy it is reading.

## How this was run

Run on 23 December 2026 with Node 26.13, on ky at commit [`1feef4d`](https://github.com/sindresorhus/ky/tree/1feef4d0774c3704a5bf1e36f3c9f4e10367b72a).

- **SpannerCG** 0.1.19, built from commit `e647ecc`. We ran its indexer, its update and its `callers` and `status` commands on the copy that it keeps on the laptop, and read the links in that copy with SQLite. For the row about servers we started its MCP server and called `spannercg_callers`. The server puts a broader tool, `spannercg_explore`, on the list that an agent sees. We asked that one too, and it went the same way: the old callers with a warning, and the new ones three seconds later. We didn't start the Spanner database, and didn't give it links from a compiler, which it can also use. So this post says nothing about how the shared graph behaves, beyond what the guide says.
- **Variance** 0.40.2, built from the main branch at `e468e69`, with `variance index` and `variance ask uses`, and for the row about servers the MCP server of `@variance-authority/help` with `docs_uses`. The second checkout was another folder on the same machine.
- **The toy** is about thirty lines of JavaScript that find one name with regular expressions. It is good for this one name and nothing else.

ky is small, 99 TypeScript files. We compared what the tools answered and which files they read. The two times above are from one run on a busy laptop, an Apple M4 Max, and are not a comparison of speed. One function in one project shows how a map gets old. It doesn't show which tool is right more often.
