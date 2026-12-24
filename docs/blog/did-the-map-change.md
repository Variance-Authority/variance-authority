# The map was right this morning

You are about to change a function, so you ask your tool who uses it, and it gives you three places. You go through the three, everything is fine, you change the function, and something breaks in a fourth. The tool hadn't lied to you. It had drawn a map of your code this morning, answered from the map, and the fourth place is one that you wrote after lunch.

Editors, code search and coding agents all work with maps of this kind, because reading a whole project for every question would take too long. In this post we make a small edit, watch the answer go out of date, and then try to repair a map without drawing it all again. This turns out to be harder than it sounds, for a reason that is hiding in the files you didn't touch.

## An ordinary morning with ky

[ky](https://github.com/sindresorhus/ky) is a small library for HTTP requests, and it has a helper that checks a number:

```ts
// source/utils/is.ts, line 8
export const isNonNegativeNumber = (value: unknown): value is number => …
```

Three files use it, at four places:

| File | Lines | In the function |
| --- | --- | --- |
| `core/Ky.ts` | 235 and 692 | `validateTimeoutOption` and `#calculateDelay` |
| `errors/ForceRetryError.ts` | 25 | the constructor |
| `utils/normalize.ts` | 69 | `normalizeRetryOptions` |

We asked two tools that draw such maps, [SpannerCG](https://github.com/cloudspannerecosystem/spannercg) from Google and [Variance Authority](../README.md), which is ours, and both found all three files.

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

The maps we had just asked were both of the second kind, one on the laptop. SpannerCG is built around the first kind as well. A team keeps one graph in a Spanner database, and its guide [says plainly](https://github.com/cloudspannerecosystem/spannercg/blob/e647ecc3732369f3ac5bdcbfcb592a780374b997/using-spannercg.md#L160) that your uncommitted changes are not in it. We didn't try that shared graph itself, only the copy that SpannerCG keeps on the laptop while it builds it.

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

There is another honest way, which is to keep the finished links, and when an edit touches a name, to work out the links of that name again, in all files. Then asking stays quick, and the work moves to the update. Both ways are in use. If you want to see the first one carried all the way, the paper on [stack graphs](https://arxiv.org/abs/2211.01224) describes it for code navigation on GitHub.

## Two real maps, after an update

As it happens, the two tools that we asked in the beginning took one way each, so we told both of them to update, and looked at what they did with ky.

SpannerCG keeps the finished links and repairs them. It read the four files, and then went further. We looked into its database before and after, and found five links that start in `Ky.ts` and `normalize.ts`, the files we never touched. They used to lead to line 8 of `is.ts`, and now they lead to line 1 of `number.ts`. That repair is exactly the step that our toy was missing.

Variance Authority writes down less, and follows a name that was passed on when you ask. It read the four files and nothing else. Both then gave the right answer, which is all three users of the moved function.

With Variance Authority we also tried the third kind of map from the beginning, a shared one with your edits laid over it. We made a second checkout of ky beside the first, with the edits in it. It started from the map of the first one, read 4 files out of 100, and answered for its own copy, while the first checkout went on answering for the old code.

So either way works, and what decides whether you get the old answer or the new one is something much simpler: has anybody told the map to update? Here is what happened when we asked right after the edit, in different ways:

| You ask | What may come back |
| --- | --- |
| From the command line, without an update | The old answer, from both tools. Variance Authority printed a warning beside it, and it prints the same warning when nothing has changed. SpannerCG printed none, and has a separate command, `status`, that counts the changed files |
| Through a server that watches your files and answers at once (SpannerCG) | The old answer, with a warning that some files have changed. Three seconds later, the right one |
| Through a server that reads your edits before it answers (Variance Authority) | The right answer, after waiting about a third of a second |

The two servers are what a coding agent usually talks to, and they show the choice that every such tool has to make. It can be quick and tell you to be careful, or it can let you wait a moment. A warning only helps if somebody reads it, though, and one that is always there is soon not read at all.

## Where it stops working

**Some facts don't fit on one page.** In `job.run()`, which `run` is it? That depends on the type of `job`, which may come from a function in another file, which got it from a third, and no page written with the other files hidden can hold the answer. You can [guess from the names](who-calls-this.md), or let a compiler look at everything. A compiler's link is a finished link, though, and after an edit it is the compiler that has to make it again.

**Some edits touch every page.** Change the setting that says where imports are looked up, and any import in the project may lead somewhere else, though not one source file has changed. A new file, or a deleted one, does the same on a smaller scale, because an import that led to one place may now lead to another.

**The update has to happen.** Pages that are cheap to replace are still old until somebody replaces them. Both servers did it by themselves, and neither tool did it when we asked our question from the command line.

**A fresh map can be wrong too.** We also asked who calls ky's private method `#calculateDelay`. SpannerCG gave the right answer, `#calculateRetryDelay`, and Variance Authority said that no file declares such a method. That is a gap in our tool: in a small class that we wrote to check, it found a method marked `private`, and missed one whose name starts with `#`. No update repairs that.

**Links don't all mean the same.** From the source, SpannerCG draws calls, from function to function, beside the imports, while Variance Authority draws only imports, from file to file. For "who could break if I change this?" the imports are often enough, but for "what happens when this runs?" you need the calls.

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

In our checkout of ky, after the edit, that gives five files: the three that use the function, the one that passes it on, and the one that declares it. Now ask your tool who uses the function. If a file is missing from its answer, open that file and see why. Git finds the word, also in a comment, so a missing file is a question and not yet a mistake.

If a coding agent uses the map for you, ask it the same thing right after an edit. It is a good moment to learn whose copy it is reading.

## How this was run

Run on 23 December 2026 with Node 26.13, on ky at commit [`1feef4d`](https://github.com/sindresorhus/ky/tree/1feef4d0774c3704a5bf1e36f3c9f4e10367b72a).

- **SpannerCG** 0.1.19, built from commit `e647ecc`. We ran its indexer, its update and its `callers` and `status` commands on the copy that it keeps on the laptop, and read the links in that copy with SQLite. Its server is the one that watches the files. We asked it with `spannercg_callers`, and also with the broader `spannercg_explore`, which is the one an agent sees on its list, and both went the same way. We didn't start the Spanner database, and didn't give it links from a compiler, which it can also use. So this post says nothing about how the shared graph behaves, beyond what the guide says, or about the links a compiler would add.
- **Variance Authority** 0.40.2, built from the main branch at `e468e69`, with `variance index` and `variance ask uses`. The second checkout was another folder on the same machine. Its server is the one that reads the edits first, and there we used `docs_uses`.
- **The toy** is about thirty lines of JavaScript that find one name with regular expressions. It is good for this one name and nothing else.

ky is small, 99 TypeScript files. The times above are from one run on a busy laptop, an Apple M4 Max, and are not a comparison of speed. One function in one project shows how a map gets old. It doesn't show which tool is right more often.
