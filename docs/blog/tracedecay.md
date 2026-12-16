# What an agent remembers after the code changes

[TraceDecay](https://github.com/ScriptedAlchemy/tracedecay) gives a coding agent a memory: facts it learned in one session, returned in the next. [Variance Authority](../README.md) keeps a record of what tests ran. Both exist so that an agent does not have to work everything out again. We stored a true fact in TraceDecay, made it false with a one-line edit, and watched what each tool did next.

## The target: how does a paused mutation resume?

TanStack Query pauses a mutation when the network is down, and continues it later. The explanation crosses four files. `onlineManager` notices the network, `QueryClient.mount` has subscribed to it, `resumePausedMutations` goes through the waiting mutations, and each one's `retryer` continues.

That is a good thing to remember. It takes several minutes to work out, it fits in one sentence, and no single file contains it. So we stored the sentence an agent might write:

> Paused mutations resume when the network returns: onlineManager fires, QueryClient.mount calls resumePausedMutations, and the retryer continue() restarts the mutation.

The sentence is true, and it is also incomplete. `mount` subscribes to window focus as well, and calls the same method there. We left the fact as it was, because memories are often like that: right about the part somebody looked at.

## Then the code changes

We deleted one line, the `await this.resumePausedMutations()` in the callback that runs when the network returns. Now the fact is false. We let TraceDecay sync its index with the edit and asked it: how does a paused mutation resume?

The fact came back first, with its trust of 0.70 unchanged. With it came a request to rate it, and two tests named "should resume paused mutations when coming online".

Nothing malfunctioned. A fact in TraceDecay is a sentence with a trust score. Its rank combines how relevant it is, how trusted it is and how old it is, with a half-life of a year. Feedback moves the trust: up by 0.05 when a fact helped, down by 0.10 when it did not. We rated this one unhelpful, and its trust became 0.60.

So the correction comes from the reader. An agent that checks the fact against the code will lower it, and after a few such sessions it will sink. An agent that believes the fact will write code on top of it. The edit itself does not count against the fact, because nothing connects the sentence to the line it describes.

## What the record does with the same edit

The [execution record](../execution-record.md) contains no sentences. It contains which tests ran which regions of which files, tied to the text of those files. When the text changes, variance compares the old regions with the new ones.

`variance select` chose 4 of 188 test files for the deleted line. In one of them, `queryClient.test.tsx`, five tests then failed.

The size of that answer needs an explanation. The record holds 2,641 tests that ran `mount`, because almost every test mounts a client. But the edit was in the callback inside `mount`, and that callback runs only when the network returns. The record keeps the two apart.

This is useful, and it is also all there is. Nothing in the record says that mutations pause, why they resume, or that focus does it too. The failing tests have names like "should notify queryCache and mutationCache if online", from which you can work out the story again, at the cost that a memory was meant to save.

## Two kinds of forgetting

| | TraceDecay's fact | variance's record |
| --- | --- | --- |
| What is kept | A sentence, with a trust score | Regions of code, with the tests that ran them |
| Who writes it | An agent or a person | The test run |
| What makes it out of date | Age, or a reader who says so | A change in the code it describes |
| What it cannot hold | Evidence that it is still true | A reason |

The last row is why we don't think of these as competitors. The most useful thing to know about a piece of code is often why it is like that, and only a memory can hold a reason. The most dangerous property of a reason is that it still sounds right after it stops being true.

If you use a memory, you can reduce that risk with a habit: store the fact together with the test that demonstrates it. "Paused mutations resume when the network returns; see `queryClient.test.tsx`" gives the next reader something to run. It is worth doing whichever tool you use, and it works in a plain Markdown file too.

## What TraceDecay does better

- **It keeps the reason.** variance has nowhere to put "we tried the other way, and it broke offline mode".
- **It needs no test run.** It indexed this repository in 1.3 seconds and was ready to answer.
- **It covers much more ground.** It offers an agent 103 tools over code, sessions and facts. variance answers a narrow set of questions about code and tests.

TraceDecay also maps tests to code, by reading the source. Its documentation calls that map a lower bound, which is an honest description. For `onQueryUpdate`, a method called through a list, it found no callers. variance's [source index](../source-index.md) did not find them either, and [another post](codegraph.md) covers a tool that did.

## How this was run

Run on 16 December 2026. The machine: M4 Max, 14 cores, 64 GB. The machine was doing other work at the time.

- TraceDecay 0.0.74, run from the command line. variance 0.39.0, built from source.
- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`. TraceDecay indexed 2,948 files there.
- We called the tools ourselves. We did not measure whether an agent does better work with either one, and we tried one fact, not a memory built up over weeks.
