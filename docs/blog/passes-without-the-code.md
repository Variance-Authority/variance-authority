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

`mutate()` doesn't do all its work at once. Much shortened, it is this:

```ts
async function mutate() {
  show({ isPaused: !isOnline() })      // part 1
  await prepare()                      // a gap: the rest of the program continues
  if (!isOnline()) await wakeUpCall()  // part 2: sleep until somebody calls
  return send()
}
```

JavaScript runs one thing at a time. An `async` function runs at once until its first `await`. There it stops, and whoever called it continues. So part 1 happens during the call to `mutate()`, and part 2 happens when the test itself stops to wait.

Now put the test beside it. The test has no `await` until after it goes online, so up to there it runs without a gap:

| What happens | Who | The network |
| --- | --- | --- |
| Go offline | test | off |
| Part 1: write down "paused" | mutation | off |
| Check that it says "paused" | test | off |
| Go online | test | **on** |
| The first gap | | on |
| Part 2: is there a network? Yes. Send the request | mutation | on |
| Check that it succeeded | test | on |

The mutation never slept. It had written down "paused", and by the time it was ready to sleep the network was back. So nothing had to wake it. With our line in place, the line does run. It finds the mutation, because it is marked as paused, and calls it. But the mutation isn't asleep yet, so the call changes nothing.

To repair the test, give the mutation its gap *before* the network returns:

```diff
 expect(observer.getCurrentResult().isPaused).toBe(true)

+await vi.advanceTimersByTimeAsync(0)
 onlineManager.setOnline(true)
```

The `0` is enough. No time passes, but the test stops for a moment, and the mutation reaches part 2 and goes to sleep. Now somebody has to wake it:

| | Line present | Line deleted |
| --- | --- | --- |
| The test as written | passes | passes |
| With the gap before going online | passes | **fails** |

## A name is a promise that nobody checks

The library was not unprotected. With the line deleted, seven other tests failed, so somebody would have noticed. But a reader who wants to know whether waking up is tested finds a test with that name, sees that it is green, and stops.

A test's name is a sentence that somebody wrote once. No part of the computer reads it. If the code changes, or if the test never did what it says, the sentence stays as it was.

The same is true of a comment, a page in the wiki, or a note that a coding agent saves for next time.

Even a record of which tests ran the line would not warn you. We keep one, with our own tool, [Variance Authority](../README.md). It names 4 of the 188 test files for this line. The seven tests that failed are in two of them, and our sleepy test is in the list as well: it did run the line, and nothing depended on it. **That a test ran a line doesn't mean that it would notice if the line were gone.**

## Break it once

You can read the test in slow motion, as we did. It is quicker to delete the line and watch. If the test fails, it needs that line. If it passes, it doesn't, whatever its name says.

Tools can do this for you. It is called mutation testing, and [another post](the-missing-line.md) shows how it works and what it can't see.

## Where it stops working

- **A test that fails when you delete a line** depends on the line. It may depend on it for a reason that has nothing to do with its name.
- **It is true for today.** Somebody can add an `await` next month and open the gap again, or close it.
- **Some lines are meant to be silent**, such as a log message or a shortcut that only saves time. Delete them, and every test should pass.

## Try it

Look in your tests for one with *resume*, *retry*, *reconnect* or *after* in its name. These are the ones where time matters. Delete the line it is about, and run it.

## How this was run

Run on 16 December 2026, on the [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, with [Vitest](https://vitest.dev) 4.1.2.

- The deleted line is in `QueryClient.mount`. The whole suite of 188 test files was run with it and without it. The table of results is for the original test, with its two mutations.
- Variance Authority 0.39.0, built from source.
