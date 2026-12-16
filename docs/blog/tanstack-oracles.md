# The branch that no generated history took

TanStack DB tests itself with [TanStack Oracles](https://github.com/TanStack/oracles). Somebody states a law, the framework generates histories (sequences of operations) by the thousand, and each one is checked against the law. In November 2026 a bug was fixed next to a guard that those tests already executed. We went back to the commit before the fix and asked two tools what the suite does not check: `oracle-gaps`, which is part of Oracles, and [Variance Authority](../README.md) (`variance` from here on). Both pointed at the branch behind the guard: none of the tests each tool looked at had taken it. Neither named the bug, and we did not write the missing history to see whether it would have.

## The target: a transaction that outlives its collection

A TanStack DB collection shows your optimistic changes while the server catches up. If you clean the collection up while a transaction is in progress, the transaction can settle later, when its rows have been discarded. A loop over the active transactions has a guard for that:

```ts
// Settlement can outlive cleanup. Keep pruning settled transactions,
// but do not republish a sibling from the discarded sync run.
if (this.lifecycle.hasStartedCleanup()) continue
```

The guard is correct as far as it goes. It does not cover a collection that is cleaned up and then started again: cleanup is over, the guard no longer applies, and discarded rows come back. The [fix](https://github.com/TanStack/db/commit/522f65777a42673a1befcb8169854002894d15c0) remembers which transactions were discarded.

Somebody had clearly thought about this line. The comment is right, and the case it leaves out is one step further along.

## Two ways to look for a gap

**`oracle-gaps` changes the code and runs the laws.** It makes a small edit, a mutant, and runs the generated histories against it. If no law fails, it says why. A **generator gap** means no history ever ran the changed code in a way that mattered. A **comparison gap** means that a history did, something different was observed, and no law objected.

The two have different repairs. For the first you write a generator that produces new histories. For the second you write a stronger law. If you have ever looked at a surviving mutant and wondered what to do about it, this is the part of Oracles to copy.

**variance starts from what the tests ran.** `variance grow` reads the [execution record](../execution-record.md) of an earlier run and lists the branches in a function that no test took, the nearest first. It makes no mutants. A separate command, `variance proves`, does break the code, to find out which tests notice.

## What each one said about the guard

This is what `oracle-gaps` reported, reduced to three of its mutants:

| Line | The change | Verdict |
| --- | --- | --- |
| 713, the guard | `M240` | generator gap |
| in `cleanup()` | `M835`, `applied.reject(…)` removed | comparison gap |
| in `cleanup()` | `M837`, `syncedMetadata.clear()` removed | comparison gap |

Eight oracle files are responsible for testing this source file, and none of their histories took the branch where cleanup has started. In `cleanup()` itself it reported eleven comparison gaps. For example, you could delete the line that rejects the promise a caller is waiting on, and no law would object.

`variance grow`, asked about the function, put the same guard first. Its record held the 29 tests of one of those eight oracle files:

```text
state.ts:713 unwalked branch CollectionStateManager/overlayActiveTransactions
  no case runs it
```

In `cleanup()`, `variance proves` found 16 calls that could be removed without any of the same 29 tests failing. Those are fewer tests than `oracle-gaps` used, so eleven and sixteen can't be compared.

How close is that to the bug? Close, and not on it. The branch nobody took is "cleanup has started". The bug needs a collection that was cleaned up *and started again*, where the guard no longer applies. A person who wrote a history for the reported branch would be working on the right line with the right objects, and might have thought of the restart. The tools did not.

```mermaid
flowchart TD
  accTitle: Three questions about a line, and who can answer each
  A["Did any test take this branch?"] -->|no| B["write a history<br/>oracle-gaps and variance grow<br/>can say this"]
  A -->|yes| C["When it was broken, did a law object?"]
  C -->|no| D["strengthen the law<br/>oracle-gaps and variance proves<br/>can say this"]
  C -->|yes| E["ask which case has no branch at all<br/>a person has to say this"]
```

## The price of each answer

| Command | What it judged | Time |
| --- | --- | --- |
| `oracle-gaps` | 18 mutants around the fix | a little under 5 minutes |
| `oracle-gaps` | the whole file: 108 of 853 mutants, then we stopped it | 10 minutes |
| `variance proves` | the whole file with one oracle file of eight, some breaks untried | 4.5 minutes |
| `variance grow` | one function, from a recorded run of one oracle file | about a second, after about 2 seconds to record |

The machine was busy, so read these as orders of magnitude. They also measure different work. Each `oracle-gaps` mutant is judged by thousands of generated histories, and that is why you can believe its answer. `grow` is quick because the tests have already run and because its question is easier: was this branch taken or not? It can't tell you that a branch was taken and the result was ignored.

We would ask the cheap question first, over a lot of code, and the expensive one about the few functions where a mistake is costly.

## What Oracles does better

- **It finds new situations.** variance reads the tests that exist. Oracles generates histories nobody wrote, and that is how you meet the combination nobody thought of.
- **It starts from what should be true.** A law outlives a refactoring. A list of untaken branches does not tell you what correct means.
- **It separates "never generated" from "generated and not compared"**, as one answer, with the repair that follows.

The work is in the laws. Somebody has to state them, build a model and tune the generators. A sync engine has an enormous number of possible histories and a few clear rules, so it repays that work. A settings page has neither, and a record of its ordinary tests is a reasonable place to begin.

## A mistake this comparison found in variance

The first time we ran it, `variance proves` was wrong. It had a shortcut: a test that makes no `expect` calls proves nothing, so don't bother to run it. Oracles does not use `expect`. Its laws compare values and throw. So variance declared that nothing in the file was proven, including lines that `oracle-gaps` had just shown to be well defended.

We removed the shortcut, and the results and times above are from after that. Counting assertions is a guess about how people write tests, and that guess fails on tests that state laws.

## How this was run

Run in November and December 2026, on an M4 Max with 14 cores and 64 GB, shared with other work, with a load average above the number of cores.

- [TanStack DB](https://github.com/TanStack/db) at `873a560805`, before the fix, with the version of `@tanstack/oracles` that its lockfile pins, and Vitest 5.1.0.
- `oracle-gaps` was run on `src/collection/state.ts` with four contexts, judged by the eight oracle files that own it. `proves` was judged by one of the eight.
- The `grow` answer was checked again on 16 December with variance 0.39.0, built from source. The timings of `oracle-gaps` and `proves` are from the earlier run, which used a development build of variance.
- We did not write a history for the reported branch, so we don't know whether doing that would have found the bug. That would have been the better experiment.
