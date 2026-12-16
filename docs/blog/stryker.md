# A perfect mutation score, and the bug it missed

[StrykerJS](https://stryker-mutator.io) changes your code in small ways and checks that a test fails each time. `variance proves` does something similar. We ran both on a 17-line function with a bug that had been there for more than two years. Both reported that its tests were excellent.

## The target: are these two objects equal?

TanStack Query uses this to decide whether a result changed:

```ts
export function shallowEqualObjects(a, b) {
  if (!b || Object.keys(a).length !== Object.keys(b).length) {
    return false
  }

  for (const key in a) {
    if (a[key] !== b[key]) {
      return false
    }
  }

  return true
}
```

Take a moment to look for the bug. The function compares the number of keys, then every value.

## The score

Stryker made 16 mutants of this function. It removed conditions, reversed comparisons, replaced `false` with `true` and emptied blocks. The tests killed all 16, for a score of 100%, and the whole run took three seconds.

`variance proves` breaks code as well, and reports by test rather than by mutant: for each break, which tests noticed. Every break in this function was noticed by at least one test.

So two tools, built separately, agree. The tests check every condition in this function.

## The bug

```ts
shallowEqualObjects({ a: 1, b: undefined }, { a: 1, c: undefined })
// true
```

Both objects have two keys. `a` matches. Then `a.b` is `undefined`, and `b.b` is `undefined` too, because it does not exist. The loop can't tell a key with the value `undefined` from a key that is missing.

It was [fixed](https://github.com/TanStack/query/pull/10777) in November with one more condition, which checks that `b` has the key at all.

## Why a perfect score is compatible with a bug

A mutation tool breaks code that is there. The bug was a condition that was not there. There is no mutant of a missing line.

The score answers "if this code were damaged, would the tests notice?" It is a good question, and for this function the answer was yes. It is not the question "is this code right?", and the number 100 makes the two easy to confuse.

This was not bad luck with one function. We had looked at eleven later fixes in the same package. Five of them were like this one: an input that nobody had considered. At three of those five, Stryker had killed every mutant. No setting would have helped.

What does find this kind of bug is something that supplies inputs nobody chose. A property such as "if the result is true, both objects have the same keys", checked against generated objects, finds it quickly if the generator likes `undefined`. A person who reads the function and asks "what if the key isn't there?" finds it too. [Another post](tanstack-oracles.md) looks at a framework built on the first idea.

## Where the two tools differ

Having agreed on the main point, they are different in daily use.

**What you get back.** Stryker gives a score and a list of survivors, in a clear HTML report. It stops at the first failing test for each mutant, which is the right way to be fast when the question is *whether* something notices. variance goes on and names every test that did and did not notice, because its question is *which* tests hold a piece of code up. You need that list to remove a duplicate test, and don't need it to judge a file.

**What gets changed.** Stryker has a long catalogue of mutations, refined over years. variance has fewer kinds of break, applied to regions that the record says a test ran.

**Speed.** It depends on the file. Stryker took three seconds for this function. variance took nine seconds, for the whole file. On other files of the package, variance was sometimes faster. On one full of retries and timers, Stryker finished in a minute and a half, and variance had no answer after five minutes.

## What Stryker does better

- **It copes with code that hangs.** Mutants in retry loops often never finish, and Stryker handles them well. Ours had trouble.
- **It supports more.** Several test runners, a wide set of mutators, sister projects for C# and Scala, and a dashboard.
- **Its result is easy to track.** One number per file is imperfect, and it fits in a CI check.

If you want to know how well a module is tested, use Stryker. `variance proves` is more useful when you already have a record and the question is about the tests themselves, as in [own fewer tests](../own-fewer-tests.md).

And when either one reports that everything is covered, that is a good moment to ask what is missing from the code instead of from the tests.

## How this was run

Run on 16 December 2026. The machine: M4 Max, 14 cores, 64 GB.

- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, before the fix, with Vitest 4.1.2. StrykerJS 10.1.1 with its Vitest runner, per-test coverage and concurrency 4. variance 0.39.0, built from source.
- Both were judged by one test file, `utils.test.tsx`, with 80 tests. We did not use the rest of the suite.
- The figures about eleven fixes and about other files come from an earlier comparison on the same package, on the same machine while it was busy with other work.
