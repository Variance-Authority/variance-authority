# The branch that no generated history took

TanStack DB tests itself with [TanStack Oracles](https://github.com/TanStack/oracles). Somebody states a law, the framework generates thousands of histories, and each one is checked against the law. In November, a bug was fixed in code that those tests already exercised. We went back to the commit before the fix and asked two tools the same question: what does this suite not check? One of them is `oracle-gaps`, which is part of Oracles. The other is [Variance Authority](../README.md).

## The target: a transaction that outlives its collection

A TanStack DB collection shows your optimistic changes while the server catches up. If you clean the collection up while a transaction is in progress, the transaction can settle later, when its rows have been discarded. A loop over the active transactions has a guard for that:

```ts
// Settlement can outlive cleanup. Keep pruning settled transactions,
// but do not republish a sibling from the discarded sync run.
if (this.lifecycle.hasStartedCleanup()) continue
```

The guard is correct as far as it goes. It does not cover a collection that is cleaned up and then started again: cleanup is over, the guard no longer applies, and discarded rows come back. The [fix](https://github.com/TanStack/db/commit/522f65777a42673a1befcb8169854002894d15c0) remembers which transactions were discarded.

The guard, the comment and the missing case are all in one place, and somebody had clearly thought about it. Most real bugs look like this.

## Two ways to look for a gap

**`oracle-gaps` changes the code and runs the laws.** It makes a small edit, a mutant, and runs the generated histories against it. If no law fails, it goes one step further than most mutation tools: it says *why*. A **generator gap** means no history ever got to the changed behaviour. A **comparison gap** means a history did, something different was observed, and no law objected.

That distinction is the best idea in this post. The two gaps have different repairs. For the first you write a generator that produces new histories. For the second you write a stronger law.

**variance reads what the tests ran.** `variance grow` uses the [execution record](../execution-record.md) of one earlier run. It lists branches in a function that no test took, the nearest first. It makes no mutants and runs nothing. A separate command, `variance proves`, does break the code, to find out which tests notice.

## What each one said about the guard

`oracle-gaps` reported a generator gap at the guard: none of the histories its laws own ever took the branch where cleanup has started. In `cleanup()` itself, it reported eleven comparison gaps. For example, you could delete the line that rejects the applied promise, and histories would behave differently with no law to object.

`variance grow`, asked about the function, put the same guard first: a branch that no case runs. In `cleanup()`, `variance proves` found that 16 calls could be removed without any of the 29 tests in one oracle file failing.

So both pointed at the right place before the fix existed. Neither found the bug. No tool told us "a collection can be restarted after cleanup". They said "nobody has ever looked here", and a person would still have to ask what could go wrong.

```mermaid
flowchart TD
  accTitle: Three questions about a line, and who can answer each
  A["Did any test take this branch?"] -->|no| B["write a history<br/>both tools can say this"]
  A -->|yes| C["Did breaking it change anything observed?"]
  C -->|"yes, and no law objected"| D["strengthen the law<br/>oracle-gaps can say this"]
  C -->|"the case was never written down"| E["think<br/>neither tool can say this"]
```

## The price of each answer

For the 18 mutants around the fix, `oracle-gaps` took a little under five minutes. For the whole file, with 853 mutants, we stopped it at ten minutes with 108 judged. `variance grow` answered in about a second. `variance proves` took four and a half minutes on the file, with one oracle file of the eight that own it, and left some breaks untried.

Those numbers don't compare like with like. Each `oracle-gaps` mutant is judged by thousands of generated histories, and that is the source of its confidence. `grow` is quick because it answers the easier half of the question: was this branch taken or not. It can't tell you that a branch was taken and the result was ignored.

The order follows from that. Ask the cheap question first, over a lot of code, and the expensive one where it matters.

## What we had to fix first

The first time we ran this comparison, `variance proves` was wrong. It had a shortcut: a test that makes no `expect` calls proves nothing, so don't bother to run it. Oracles does not use `expect`. Its laws compare values and throw. So variance declared that nothing in the file was proven, including lines that `oracle-gaps` had just shown to be well defended.

We removed the shortcut. The general point is that counting assertions is a guess about how people write tests, and a law-based framework is a good way to find out that you made it.

## What Oracles does better

- **It finds new situations.** variance reads the tests that exist. Oracles generates histories nobody wrote, and that is how you meet the combination nobody thought of.
- **It starts from what should be true.** A law outlives a refactoring. A list of untaken branches does not tell you what correct means.
- **It separates "never generated" from "generated and not compared"**, as one answer, with the repair that follows.

The price is the laws. Somebody has to state them, build a model and tune the generators. For a sync engine that is obviously worth it. For a settings page it usually isn't, and there a record of ordinary tests is a reasonable place to begin.

## How this was run

Run in November and December 2026, on an M4 Max with 14 cores and 64 GB, shared with other work, with a load average above the number of cores.

- [TanStack DB](https://github.com/TanStack/db) at `873a560805`, before the fix, with the version of `@tanstack/oracles` that its lockfile pins, and Vitest 5.1.0.
- `oracle-gaps` was run on `src/collection/state.ts` with four contexts, judged by the eight oracle files that own it. `proves` was judged by one of the eight.
- The `grow` answer was checked again on 16 December with variance 0.39.0, built from source. The timings of `oracle-gaps` and `proves` are from the earlier run, which used a development build of variance.
- We did not repair the gaps and confirm that a new history would have failed. That would have been the better experiment.
