# Why does this test pass with the code deleted?

There is a test called *can be aborted*. We deleted the line that stops the work, ran the test file, and the test passed. It is not a careless test. It asks for a piece of work, aborts it before it starts, and checks that the abort arrived, with the right message, and quickly. All of that is true. And ten seconds later, when the test was long over, the aborted work was done anyway.

This isn't only a laboratory trick. Some years ago the library was published without that line, with this test in its suite, and stayed so for two years.

To see how a correct test can miss the thing it is named after, we will watch it in slow motion.

## A door that lets one person through

The library is [p-throttle](https://github.com/sindresorhus/p-throttle), and it does one small useful thing. Suppose a service on the internet lets you ask one question every ten seconds. You have a function that asks. You wrap it:

```js
const ask = pThrottle({ limit: 1, interval: 10_000 })(askTheService)

ask()   // runs now
ask()   // waits, and runs ten seconds later
```

The second call waits in a queue. How does a program wait? It asks the clock: *wake me in ten seconds*. In JavaScript that is `setTimeout`, and you get back a ticket with a number. If you change your mind, you give the number to `clearTimeout`, and nobody will wake you.

Now suppose the user closes the window, and you don't want the waiting calls any more. You can abort them. The documentation promises it in three words: "Abort pending executions."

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

You would let this pass in a review. So would we. And this is the line we took out, in the part of the library that runs when you abort:

```diff
 for (const timeout of queue.keys()) {
-  clearTimeout(timeout)               // nobody will wake you
   queue.get(timeout)(signal.reason)   // tell the one who waits
 }

 queue.clear()
```

The test is green with the line, and green without it.

## In slow motion

We added a line of output to every step, and looked at the clock.

| Time | With the line | Without the line |
| --- | --- | --- |
| 1 ms | The first call runs | The first call runs |
| 1 ms | The second call asks to be woken in 10 seconds | The second call asks to be woken in 10 seconds |
| 1 ms | Abort | Abort |
| 1 ms | The alarm is switched off | |
| 1 ms | The caller is told: aborted | The caller is told: aborted |
| 1 ms | **The test ends. It passed** | **The test ends. It passed** |
| 10,004 ms | | The alarm rings. The second call runs |

Look at the row where the test ends. Above it, the two columns differ in one place, and the test doesn't look there. The big difference is below it, and there is nobody left to look.

## Four small silences

It is strange that no test complained. A function ran that shouldn't have. Why was it so quiet? Three things came together in this test, and a fourth kept its neighbours quiet. Each of them is ordinary.

**Aborting is two jobs.** One is to tell the person who waits: "don't wait any longer". The other is to stop the work. When you say "abort", you think of one thing. The code does two, on two lines, and all the checks in the test are about the first.

**The work left no trace.** The function in the test is `async () => {}`. It does nothing, so nobody can see whether it was done. It is natural to write it like this, because in a test about waiting you don't care what the work is.

**The answer came too late to matter.** When the work was done after all, the library tried to hand over its result. But the promise had already been rejected, and a promise can be settled only once. The second answer is dropped without an error. That is a sensible rule, and here it hides the evidence.

**The queue was empty.** Other tests of this library check after an abort that nothing waits in the queue any more. It's true: `queue.clear()` forgets all the tickets. But forgetting the number of your ticket doesn't switch off the alarm. It only means that you can't switch it off any more.

## Not yet is not never

There is a more general reason under these four. When the test ends, the work has been done once in both versions. The test could even have counted, and it would have been satisfied.

We tried that. We gave the test a function that counts, checked that it was called once, and deleted the line again. Still green. At this moment "it was cancelled" and "it hasn't happened yet" look exactly the same.

**You can't see that something doesn't happen. You can only wait long enough, and see that it didn't.**

If you want to see it from outside, as a user of the library would, the repair needs two changes, and neither is enough without the other:

```diff
-  interval: 10_000
+  interval: 200
+let calls = 0

 // … the same test, with a function that does calls++ …

+await delay(interval * 2)
+t.is(calls, 1)
```

Leave a trace, and wait until after the moment when it would have happened.

| | With the line | Without the line |
| --- | --- | --- |
| The test as it was | passes | passes |
| Counting, without waiting | passes | passes |
| Waiting, without counting | passes | passes |
| Waiting, then counting | passes | **fails**: 2 calls, and not 1 |

The price is that the test now really waits, and somebody must choose how long. The way out is a clock that the test can turn by hand. Most test tools have one, and it is called a fake clock or fake timers. You say "ten seconds have passed", and it is so.

A fake clock gives you another way, too. It knows which alarms are set, so you can ask it directly: is any left? Then you don't wait, and don't count. You have turned "it will not happen" into something that you can see now. This is quicker, but it looks inside: it checks that the alarm is off, and trusts you that the alarm was the only way to start the work.

## It really happened

We said that the library was published without this line. The abort came in January 2017, and the test with it. The line wasn't there. In February 2019 [somebody noticed](https://github.com/sindresorhus/p-throttle/pull/14) that calls were still being made after an abort, and added it. One line.

We ran the test of that time on the code of that time, and it passed. For two years its name said that aborting works, every time somebody ran the tests.

The story has a second half. The repair came without a test. So from 2019 on, somebody could have deleted the line again, and nobody would have known. We tried this on the code from the beginning of September 2026, and all 90 tests passed without it. A few days later a new test came in, for another problem. It uses a fake clock, and asks the question from above: is any alarm left? If you delete the line today, this one test fails out of 99, and you are saved, by luck, by a test with another name.

## A name is a promise that nobody checks

Why didn't anybody look more closely? Because the test is called *can be aborted*. If you want to know whether aborting is tested, you search for "abort", you find it, it is green, and you are done. We would be too.

A name is a sentence that somebody wrote once. No part of the computer reads it. When the code changes, or if the test never did quite what it says, the sentence stays. The same is true of a comment, of a page in the wiki, and of the note that a coding agent leaves for the next one.

A coverage report doesn't help here either. The test ran the line. It went through it, and the line did its work, and nothing in the test depended on it. So the line is green in the report, and that is true as well.

## Break it once

There is a quick way to find out what a test really needs, and it takes less time than reading it. Delete the line, and run the test file.

If it fails, look at the message. Is it about the thing in the name? Then you have what you thought you had. If it passes, you have learned something that no report would have told you.

Tools can do this for a whole project. It is called mutation testing, and [another post](the-missing-line.md) shows how it works, and what it can't find.

## Where it stops working

- **A failure isn't proof.** A test can fail without the line for a reason that has nothing to do with its name. Read the message.
- **Some lines should be silent.** Delete a log message, or a shortcut that only saves time, and every test should pass.
- **Waiting costs time, and a little is sometimes too little.** On a slow and busy machine the unwanted call can come later than your test is ready to wait, and then the bug is missed. A fake clock is faster, and doesn't have this problem.
- **It is true for today.** Next month somebody changes the test, and you won't delete the line again to see.
- **Other tests can help by accident.** At first we looked at one test only, and a test with another name knew better. Always run the others too, before you say that nobody would notice.

## Try it

Search your tests for names with *abort*, *cancel*, *stop*, *unsubscribe*, *close* or *only once*. They all promise that something will **not** happen.

In each, look for two things. Would it leave a trace if it happened anyway? And does the test wait until after the moment when it would? If one is missing, delete the line that stops it, and run the test.

## How this was run

Run on 16 December 2026, on p-throttle 8.1.1 at `a0d20bf8`, with [AVA](https://github.com/avajs/ava) 6.4.1 and Node 24.21.0.

- "Passes" for the test without the line means in its file, with the other tests. If you run this one test alone, it passes its checks, and then AVA complains that the program doesn't finish, because the alarm is still set. That is a useful complaint. In the whole file nobody hears it, because the alarm rings while other tests are running.
- The test file has 59 tests and all of them pass without the line. The one that fails is in another file.
- The versions without the line are 1.1.0, 2.0.0 and 2.1.0. The test we ran on them is the one from 2.1.0, of December 2018. To run it on a new version of Node, we removed an import that no longer works, and one other test that used it.
- With "counting, without waiting" and the reverse, the line was deleted in one run each. The other results were the same in three runs.
