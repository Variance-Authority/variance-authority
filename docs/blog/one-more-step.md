# The tests visit every branch. Where can a bug hide?

Coverage colours the lines your tests have run. Suppose everything is green: every line, and both sides of every `if`. There is still a place for a bug to hide, and coverage can't colour it, because it isn't a line. It is an order: do this, then that, then this again. [TanStack DB](https://tanstack.com/db) had such a bug until November 2026. We wrote a test for the one branch that nobody had tested, ran it on five thousand random stories, and it passed every time with the bug inside. Then we added one more step.

## Four steps to bring back the dead

TanStack DB keeps a collection of rows. It shows your new row at once, while the server is still thinking. Two things can happen to a collection that matter here: you can clean it up, which throws its rows away, and you can start it again.

A row can be on its way to the server at the moment of the cleanup. When the answer arrives, the row must not come back, so the code has a guard. In short:

```ts
for (const transaction of active) {
  if (this.lifecycle.hasStartedCleanup()) continue
  // … show this transaction's rows
}
```

Is the collection cleaned up? Then skip. That is correct. Now do this:

```text
1. insert a row        the row is shown
2. clean up            the row is gone
3. start again         the collection is empty
4. insert another row  … and the first row is back
```

At step 4 the collection is alive, so the guard says "not cleaned up" and lets everything pass, including the old row from before. The guard remembers *that* a cleanup is in progress. It doesn't remember *which rows* were thrown away. [The repair](https://github.com/TanStack/db/commit/522f65777a42673a1befcb8169854002894d15c0) does.

## Both sides of the `if` are fine

Look at the guard alone. It has two sides. In steps 1 and 2 we can visit both: skip, and don't skip. Each side does the right thing at that moment. Coverage is complete after two steps, and the bug needs four.

Coverage is a map of places, and it marks where you have been. The bug is a route. You can visit every street in a town and never walk the one route that goes past the same house twice.

## Let the computer walk

Nobody writes a test for every order of steps, because there are too many. With four kinds of step and twelve steps in a row, there are more than 16 million orders. But a computer can walk at random, if you tell it two things: which steps exist, and what must always be true.

Our rule was: *a row discarded by a cleanup never comes back.* We used [fast-check](https://fast-check.dev) to generate the walks, 1,000 at a time, from five different random starts:

| Steps a walk may use | Result |
| --- | --- |
| insert, settle, clean up | All 5,000 walks passed |
| insert, settle, clean up, **start again** | Failed from all five starts, after 1 to 80 walks |

(*Settle* means that the server has answered.)

The first row is the surprise. Those walks did go through the guarded branch, so a coverage report would have turned green, and we could have stopped there. The branch was tested and the bug was in no danger. The second row needed at most 80 walks, and then the tool removed every step that wasn't necessary and returned the four you saw above.

**Random steps find only the routes that your list of steps allows.** The word *start again* was missing from the list, and no amount of walking makes up for it.

## Two kinds of silence

When a test says nothing about a change in the code, there are two possible reasons, and they need different repairs. [TanStack Oracles](https://github.com/TanStack/oracles), the framework that this project uses to test itself, separates them. It damages the code, sends its random walks through, and reports one of these:

- **Nobody went there.** No walk used the damaged code. Add a kind of step.
- **Nobody looked.** A walk went through, something came out different, and no rule objected. Add a rule.

For the guard it said the first. For some lines in `cleanup()` it said the second: you could delete the line that tells a waiting caller "this failed", and no rule would complain.

The maintainers found this bug with Oracles, by the same move: they let a walk clean up in the middle and continue.

## Where it stops working

- **You have to state the rule.** "A discarded row never comes back" took an understanding of the product. If you can't say what must always be true, random walks have nothing to check.
- **The steps must be real.** If a walk does something that no user or server can do, you will repair bugs that nobody has.
- **We knew the answer.** We added *start again* because we had read the repair. The useful habit is the question that leads there, and we can't show that it always does.

## Try it

Take something in your code that can be closed, stopped, cancelled or logged out. Find the test that closes it, and see what the test does next. Usually it ends there. Add one line: open it again. Then do the first thing once more.

## How this was run

Run on 16 December 2026, on [TanStack DB](https://github.com/TanStack/db) at `873a560805`, before the repair, with [Vitest](https://vitest.dev) 5.1.0.

- The walks used fast-check 4.10.2 with up to 12 steps each. With the repair applied, both rows pass.
- TanStack Oracles was run in November 2026, at `fe532f4`, on 18 changes to the guard and to `cleanup()`. We wrote our own walks with fast-check and not with Oracles.
- The branch that no test had taken was also what our own tool, [Variance Authority](../README.md), reported first for this function. It did not mention a restart either.
