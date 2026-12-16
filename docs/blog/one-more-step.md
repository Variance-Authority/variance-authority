# The tests visit every branch. Where can a bug hide?

Coverage colours the lines your tests have run. Suppose everything is green: every line, and both sides of every `if`. There is still a place for a bug to hide, and coverage can't colour it, because it isn't a line. It is an order: do this, then that, then this again. [TanStack DB](https://tanstack.com/db) had such a bug until November 2026. It sat beside an `if` with one side that none of the tests we looked at had taken. So we wrote a test that takes it, in thousands of random orders, and it passed every time with the bug inside. Then we allowed one more kind of step.

## A row that comes back

TanStack DB keeps a collection of rows. It shows your new row at once, while the server is still thinking. Two things can happen to a collection that matter here: you can clean it up, which throws its rows away, and you can start it again.

Each unsaved row belongs to a *transaction*, which stays active until the server answers. Every time something happens, an insert or an answer, the collection builds its list of unsaved rows again from all the active transactions. A cleanup can come while one of them is still waiting. Its rows were thrown away, so they must not return the next time the list is built. The code has a guard for that. In short:

```ts
for (const transaction of active) {
  if (this.lifecycle.hasStartedCleanup()) continue
  // … show this transaction's rows
}
```

Is the collection cleaned up? Then skip. That is correct. Now do this:

```text
1. insert a row        the row is shown, the server has not answered
2. clean up            the row is gone, the server still has not answered
3. restart             the collection is empty
4. insert another row  … and the first row is back
```

At step 4 the list is built again, from two active transactions: the new one, and the old one that still waits. The collection is alive, so the guard says "not cleaned up" and lets both pass. The guard knows *that* the collection is cleaned up now. It doesn't remember *which rows* were thrown away before. [The repair](https://github.com/TanStack/db/commit/522f65777a42673a1befcb8169854002894d15c0) keeps a list of the transactions that a cleanup discarded, and skips those.

If the server did save the first row, it will come back one day, from the server. That is a different thing from showing a row that was discarded.

## Both sides of the `if` are fine

Look at the guard alone. It has two sides. Suppose a test visits both. Insert a row, and the list is built without skipping. Clean up, let the server answer, and the list is built again, this time skipping. Both sides have run, each did the right thing, and the guard would be green in the coverage report. None of that includes a restart.

Coverage marks the places you have been. This bug is in the order you go through them.

## Let the computer walk

Nobody writes a test for every order of steps, because there are too many. With four kinds of step and twelve steps in a row, there are more than 16 million orders. But a computer can walk at random, if you tell it two things: which steps exist, and what must always be true.

Our rule was: *an unsaved row discarded by a cleanup is never shown again.* We used [fast-check](https://fast-check.dev) to generate the walks, 1,000 at a time, with five different random seeds:

| Steps a walk may use | Result |
| --- | --- |
| insert, settle, clean up | All 5,000 walks passed |
| insert, settle, clean up, **restart** | Failed with all five seeds, after 1 to 80 walks |

(*Settle* means that the server has answered.)

After each step of a walk, the test compares the rows on the screen with the rows that were discarded. If one appears in both, the rule is broken.

The first row is the surprise. Those walks did take the side of the guard that no test had taken, so a coverage report would have turned green, and we could have stopped there with the bug still in the code. The second row needed at most 80 walks, and then the tool removed every step that wasn't necessary and returned the four you saw above.

**Random steps find only the routes that your list of steps allows.** The word *restart* was missing from the list, and no amount of walking makes up for it.

## Two kinds of silence

When a test says nothing about a change in the code, there are two possible reasons, and they need different repairs. [TanStack Oracles](https://github.com/TanStack/oracles), the framework that this project uses to test itself, separates them. It damages the code, sends its random walks through, and reports one of these:

- **Nobody went there.** No walk used the damaged code. Add a kind of step.
- **Nobody looked.** A walk went through, something came out different, and no rule objected. Add a rule.

We asked it about the code as it was before the repair. For the guard it said the first. For 11 of the changes we tried in `cleanup()` it said the second: you could delete the line that tells a waiting caller "this failed", and no rule would complain.

Neither answer mentions a restart. That step came from people: in the commit that repairs the bug, the maintainers also taught one of their generators to clean up in the middle of a walk and carry on, and it fails on the old code.

## Where it stops working

- **You have to state the rule.** "A discarded row is never shown again" took an understanding of the product. If you can't say what must always be true, random walks have nothing to check.
- **The steps must be real.** If a walk does something that no user or server can do, you will repair bugs that nobody has.
- **We knew the answer.** We added *restart* because we had read the repair. The useful habit is the question that leads there, and we can't show that it always does.

## Try it

Take something in your code that can be closed, stopped, cancelled or logged out. Find the test that closes it, and see what the test does next. Usually it ends there. Add one line: open it again. Then do the first thing once more.

## How this was run

Run on 16 December 2026, on [TanStack DB](https://github.com/TanStack/db) at `873a560805`, before the repair, with [Vitest](https://vitest.dev) 5.1.0.

- The walks used fast-check 4.10.2 with up to 12 steps each. With the repair applied, both rows pass.
- TanStack Oracles was run in November 2026, at `fe532f4`, on 18 changes to the guard and to `cleanup()`. We wrote our own walks with fast-check and not with Oracles.
- "None of the tests we looked at" are the eight test files that the project makes responsible for this source file.
