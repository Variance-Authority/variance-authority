# The test that left ten seconds early

[p-throttle](https://github.com/sindresorhus/p-throttle) has a test called *can be aborted*. We deleted the line that stops the work, ran the test file, and the test passed. It would be easy to blame the test, but it is a careful one: it asks for a piece of work, aborts it before it starts, and checks that the abort arrived with the right message, and that it arrived quickly. All of that is true with or without the line. The only trouble is that ten seconds later, when the test was long over, the aborted work was done anyway.

We would like to call this a laboratory trick, except that the library was once published without that line, with this very test in its suite, and stayed that way for two years. So the interesting question isn't who got it wrong, because we would have approved that test ourselves. It is how a correct test can miss the one thing it is named after, and the best way to see that is in slow motion.

## A door that lets one person through

The library does one small and very useful thing. Suppose a service on the internet lets you ask one question every ten seconds, and you have a function that asks. You wrap the function, and from then on the library makes sure that you don't ask too often:

```js
const ask = pThrottle({ limit: 1, interval: 10_000 })(askTheService)

ask()   // runs now
ask()   // waits, and runs ten seconds later
```

The second call waits in a queue, and a program that wants to wait has to ask the clock for a wake-up call. In JavaScript that is `setTimeout`, which gives you back a ticket with a number on it. If you change your mind you hand the number to `clearTimeout`, and nobody will wake you.

Now suppose the user closes the window, and the calls that are still waiting have become pointless. You can abort them, which the documentation promises in three words: "Abort pending executions."

## The test

Here it is, slightly shortened:

```js
test('can be aborted', async t => {
  const controller = new AbortController()
  const ask = pThrottle({ limit: 1, interval: 10_000, signal: controller.signal })(
    async () => {},
  )

  await ask()                          // the first call runs at once
  const promise = ask()                // the second has to wait
  controller.abort(new Error('aborted'))

  const error = await t.throwsAsync(promise)
  t.is(error.message, 'aborted')       // it was told
  t.true(end() < 100)                  // milliseconds since the start: it was told quickly
})
```

You would let this through a review, and so would we. And this is the line we took out, from the part of the library that runs when you abort:

```diff
 for (const timeout of queue.keys()) {
-  clearTimeout(timeout)               // nobody will wake you
   queue.get(timeout)(signal.reason)   // tell the one who waits
 }

 queue.clear()
```

The test is green with the line, and just as green without it.

## The same ten seconds, twice

To find out where the two versions part ways, we added a line of output to every step and watched the clock.

| Time | With the line | Without the line |
| --- | --- | --- |
| 1 ms | The first call runs | The first call runs |
| 1 ms | The second call asks to be woken in 10 seconds | The second call asks to be woken in 10 seconds |
| 1 ms | Abort | Abort |
| 1 ms | The alarm is switched off | |
| 1 ms | The caller is told: aborted | The caller is told: aborted |
| 1 ms | **The test ends. It passed** | **The test ends. It passed** |
| 10,004 ms | | The alarm rings. The second call runs |

Look at the row where the test ends. Above it the two columns differ in a single place, the alarm, and the test never asks about the alarm. The difference you would actually care about is in the row below, and by then there is nobody left to look.

## Four small silences

It is still a little strange that nothing complained when a function ran that shouldn't have. It took three things coming together to keep this test quiet, and a fourth to keep its neighbours quiet as well, and every one of them is perfectly ordinary.

**Aborting is two jobs.** One is to tell the person who waits that there is no point in waiting any longer, and the other is to stop the work. When you say "abort" you have a single thing in mind, while the code does two, on two separate lines, and every check in this test is about the first.

**The work left no trace.** The function in the test is `async () => {}`, which does nothing, so nobody can tell whether it was done. It is also the natural thing to write, because in a test about waiting you don't care what the work is.

**The answer came too late to matter.** When the work was done after all, the library tried to hand over its result. By that time the promise had already been rejected, and since a promise can be settled only once, the second answer is dropped without an error. It is a sensible rule that happens, here, to dispose of the evidence.

**The queue was empty.** Other tests of this library check that nothing is waiting in the queue after an abort, and they are right, because `queue.clear()` forgets all the tickets. But losing the number of your ticket doesn't switch off the alarm, it only means that now you can't switch it off even if you want to.

## "Not yet" looks a lot like "never"

Under those four sits a more general reason. At the moment the test ends, the work has been done exactly once in both versions, so even a test that counted would have been satisfied. We tried it, to be sure: we gave the test a function that counts, checked that it was called once, deleted the line again, and it was still green. At that moment "it was cancelled" and "it hasn't happened yet" look exactly the same.

**You can't see that something doesn't happen. You can only wait long enough, and see that it didn't.**

If you want to see it from outside, the way a user of the library would, the repair takes two changes:

```diff
-  interval: 10_000
+  interval: 200
+let calls = 0

 // … the same test, with a function that does calls++ …

+await delay(interval * 2)
+t.is(calls, 1)
```

In other words, leave a trace, and then stay until after the moment when the thing would have happened. Neither half is of any use without the other, which is easier to believe when you see all four combinations:

| | With the line | Without the line |
| --- | --- | --- |
| The test as it was | passes | passes |
| Counting, without waiting | passes | passes |
| Waiting, without counting | passes | passes |
| Waiting, then counting | passes | **fails**: 2 calls, and not 1 |

The price is that the test now really waits, and somebody has to choose for how long. The usual way out is a clock that the test can turn by hand, known as a fake clock or fake timers, which most test tools have. You say "ten seconds have passed", and so they have.

A fake clock also offers a shortcut. It knows which alarms are set, so you can simply ask it whether any are left, without waiting for anything or counting anything, and "it will not happen" becomes something you can see right now. It is quicker, but you should know what you are trading: such a test looks inside, checks that the alarm is off, and trusts you that the alarm was the only way for the work to start.

## Two years without a line

Back to those two years. The abort came to p-throttle in January 2017 and brought its test along, but not the line. In February 2019 [somebody noticed](https://github.com/sindresorhus/p-throttle/pull/14) that calls were still being made after an abort, and added it, which took exactly one line. We ran the test of that time against the code of that time, and it passed, so for two years its name had been telling everybody who ran the suite that aborting works.

The story has a second half, because the repair came without a test. From 2019 on, the line could have been deleted again and nobody would have known. We tried this on the code from the beginning of September 2026, and all 90 tests passed without it. Then, a few days later, a new test came in for a different problem, and it happens to use a fake clock and to ask the very question from above: is any alarm left? If you delete the line today, that one test out of 99 fails, and you are saved, by luck, by a test with another name.

## A name is a promise that nobody checks

Why did nobody look more closely in all that time? Probably because the test is called *can be aborted*. If you want to know whether aborting is tested, you search for "abort", you find the test, it is green, and you get on with your day. We would have done the same.

But a name is only a sentence that somebody wrote once, and no part of the computer ever reads it. When the code changes underneath, or when the test never did quite what it says, the sentence stays as confident as it was. The same goes for a comment, for a page in the wiki, and for the note that one coding agent leaves for the next.

A coverage report doesn't help either. The test did run the line, the line did its work, and nothing in the test depended on it, so the report shows it in green, and the report isn't wrong.

## Break it once

There is a way to find out what a test really needs, and it takes less time than reading the test does: delete the line, and run the test file. If it fails, read the message and see whether it is about the thing in the name, in which case you have what you thought you had. If it passes, you have learned something that no report would have told you.

There are tools that do this for a whole project, which is called mutation testing, and [another post](the-missing-line.md) shows how it works and what even that can't find.

## Where it stops working

- **A failure isn't proof.** A test can fail without the line for a reason that has nothing to do with its name, which is why you should read the message and not only the colour.
- **Some lines should be silent.** If you delete a log message, or a shortcut that only saves time, every test should pass.
- **Waiting costs time, and a little is sometimes too little.** On a slow and busy machine the unwanted call can come later than your test is prepared to wait, and then the bug is missed. A fake clock is faster and doesn't have this problem.
- **It is true for today.** Next month somebody will change the test, and you won't delete the line again to see.
- **Other tests can help by accident.** At first we looked at one test only, while a test with another name knew better, so run the others too before you say that nobody would notice.

## Try it

Search your tests for names with *abort*, *cancel*, *stop*, *unsubscribe*, *close* or *only once*, because all of them promise that something will **not** happen. For each one, ask whether it would leave a trace if it happened anyway, and whether the test stays until after the moment when it would. If the answer to either is no, delete the line that stops it, run the test, and see who complains.

## How this was run

Run on 16 December 2026, on p-throttle 8.1.1 at `a0d20bf8`, with [AVA](https://github.com/avajs/ava) 6.4.1 and Node 24.21.0.

- "Passes" for the test without the line means in its file, together with the other tests. If you run this one test alone, it passes its checks, and then AVA complains that the program doesn't finish, because the alarm is still set. That is a useful complaint, but in the whole file nobody hears it, because the alarm rings while other tests are running.
- The test file has 59 tests, and all of them pass without the line. The one that fails is in another file.
- The versions without the line are 1.1.0, 2.0.0 and 2.1.0. The test we ran on them is the one from 2.1.0, of December 2018. To run it on a new version of Node, we removed an import that no longer works, and one other test that used it.
- With "counting, without waiting" and the reverse, the line was deleted in one run each. The other results were the same in three runs.
