# Why does this test pass with the code deleted?

There is a test in [TanStack Query](https://tanstack.com/query) called *should resume paused mutations when coming online*. We deleted the line that resumes paused mutations when you come online. The test passed. It isn't a careless test: it goes offline, checks that the mutations are paused, comes back, and checks that they succeeded. To see what happened you have to look at it in slow motion, because the whole story takes place between two ticks of the clock.

## The test

A mutation is a request that changes something on the server. Without a network it has to wait, and that is called paused. Here is the test, with one mutation where the original has two:

```ts
onlineManager.setOnline(false)

void observer.mutate()
expect(observer.getCurrentResult().isPaused).toBe(true)

onlineManager.setOnline(true)

await vi.advanceTimersByTimeAsync(0)
expect(observer.getCurrentResult().status).toBe('success')
```

Read it aloud and it is the name of the test: offline, paused, online, success. And this is the line that we deleted from the library, in the function that runs when the network returns:

```diff
 if (online) {
-  await this.resumePausedMutations()
   this.#queryCache.onOnline()
 }
```

With that line gone, nobody wakes the mutation. It should sleep for ever.

## In slow motion

`mutate()` doesn't do all its work at once. JavaScript runs one thing at a time, and at an `await` a function stops and lets the rest of the program continue. So `mutate()` has two parts, with a gap between them:

1. Is there a network? No. Write down `isPaused: true`.
2. *A moment later:* is there a network? If not, go to sleep until somebody calls.

Now put the test beside it. The test has no `await` before its last lines, so it runs without a gap:

| What happens | Who | The network |
| --- | --- | --- |
| Go offline | test | off |
| Part 1: write down "paused" | mutation | off |
| Check that it says "paused" | test | off |
| Go online | test | **on** |
| The first gap | | on |
| Part 2: is there a network? Yes. Send the request | mutation | on |
| Check that it succeeded | test | on |

The mutation never slept. It had put up the sign that says "paused", and before it could close its eyes the network was back. So nothing had to wake it, and the line we deleted had no part in the story.

The repair is one tick of the clock. We let the time advance once *before* going online. The mutation goes to sleep, and has to be woken:

| | Line present | Line deleted |
| --- | --- | --- |
| The test as written | passes | passes |
| With one tick before going online | passes | **fails** |

## A name is a promise that nobody checks

Why did nobody notice? Because the name is right there. A reader who wants to know whether waking up is tested finds a test with that name, sees that it is green, and stops.

A test's name is a sentence that somebody wrote once. No part of the computer reads it. If the code changes, or if the test never did what it says, the sentence stays as it was.

The same is true of every sentence near the code: a comment, a page in the wiki, a note that a coding agent saves for next time. We tried that too. [TraceDecay](https://github.com/ScriptedAlchemy/tracedecay) keeps such notes for an agent, each with a number for how much to trust it. We stored a true sentence about how mutations wake up, deleted the same line, and asked again. The sentence came back first, with its trust of 0.70 unchanged. That is how it is designed: trust changes when a reader says that the note was wrong. The edit can't say it, because nothing connects a sentence to a line.

A number did know. We keep a record of which tests run which code, with our own tool, [Variance Authority](../README.md), and for the deleted line it chose 4 of the 188 test files. We ran all 188 to check. Seven tests failed, and they were in two of those four files. Our test was in one of the four as well, and it wasn't among the seven. **A record shows that a test was there. It doesn't show that the test was looking.**

## Break it once

There is one way to find out what a test checks, and it takes a minute: delete the line, and watch. If the test fails, the name is true today. If it passes, you have learned something that you can't learn by reading.

Tools can do this for you. It is called mutation testing, and [another post](the-missing-line.md) shows how it works and what it can't see.

## Where it stops working

- **A test that fails when you delete a line** proves that it depends on the line. It may depend on it for a reason that has nothing to do with its name.
- **It is true for today.** Somebody can add an `await` next month and open the gap again, or close it.
- **Some lines are meant to be silent**, such as a log message or a shortcut that only saves time. Delete them, and every test should pass.

## Try it

Look in your tests for one with *resume*, *retry*, *reconnect* or *after* in its name. These are the ones where time matters. Delete the line it is about, and run it.

## How this was run

Run on 16 December 2026, on the [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, with [Vitest](https://vitest.dev) 4.1.2.

- The deleted line is in `QueryClient.mount`. The whole suite of 188 test files was run with it and without it.
- TraceDecay 0.0.74, from the command line, with one stored fact. It had indexed the edit before we asked again. Variance Authority 0.39.0, built from source.
