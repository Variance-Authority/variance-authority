# A perfect mutation score, and the bug it missed

[StrykerJS](https://stryker-mutator.io) changes your code in small ways and checks that a test fails each time. `variance proves`, a command of [Variance Authority](../README.md), also breaks code to see which tests notice. We ran both on a 13-line function that had a bug in it for [more than two years](https://github.com/TanStack/query/commit/61f4d747883ce67cf4edcc65f9a7693fa2bc7b6a). Neither found anything wrong with its tests. That is the correct answer to the question both tools ask, and it is worth knowing what the question leaves out.

## The target: are these two objects equal?

[TanStack Query](https://tanstack.com/query) uses this function to decide whether a result changed, and so whether to tell your component. Here it is with the types removed:

```js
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

It compares the number of keys, then every value. The bug is in these lines, if you want to look for it before reading on.

## The score

Stryker made 16 mutants of this function. It removed conditions, reversed comparisons, replaced `false` with `true` and emptied blocks. The tests killed all 16, for a score of 100%.

`variance proves` reports by test: for each break, which tests noticed. It made 13 breaks in this function, and at least one test noticed each of them.

Two tools with different sets of changes agree: damage this function, and a test fails.

## The bug

```js
shallowEqualObjects({ id: 1, error: undefined }, { id: 1, data: undefined })
// true
```

Both objects have two keys, and `id` matches. Then the loop reads `error` from both. In the first object its value is `undefined`. In the second there is no such key, which also reads as `undefined`. The function calls two different objects equal, and code that relies on it does not report the change.

It was [fixed](https://github.com/TanStack/query/pull/10777) in November 2026 with one more condition, which checks that `b` has the key at all. The same fix made the loop ignore inherited keys.

## Why both can be true

A mutation tool breaks code that is there. The bug was a condition that was not there, and a missing line has no mutant. Mutants of the lines around it may survive and point at it, or may not.

The score answers "if this code were damaged, would the tests notice?" For this function the answer was yes. It does not answer "is this code right?", and the number 100 makes the two easy to confuse.

Was this function a special case? We chose it from eleven bug fixes in five source files of the same package. Five of the eleven, this one included, were of this kind: an input nobody had considered.

| Fix | The input | Stryker at that place |
| --- | --- | --- |
| [This one](https://github.com/TanStack/query/pull/10777) | same number of keys, different keys | every mutant killed |
| [A cancelled retry](https://github.com/TanStack/query/pull/11537) | a retry cancelled while paused | every mutant killed |
| [A page parameter](https://github.com/TanStack/query/pull/11527) | `null` | every mutant killed |
| [Matching keys](https://github.com/TanStack/query/pull/12651) | an array against a plain object | 3 of 19 survived |
| [A new observer](https://github.com/TanStack/query/pull/12743) | no previous options | 4 of 7 survived |

In the last two, somebody who followed up the survivors might have found the bug. `variance proves` was no closer to the bugs: in November it left at least one break unnoticed at the last three places, and never finished on the file with the retry.

One thing that can find such a bug is a tool that supplies inputs nobody chose.

## We tried generated inputs

The rule is easy to state: if the function says that two objects are equal, they have the same keys. We gave it to [fast-check](https://fast-check.dev), which generates inputs and looks for one that breaks the rule. We tried four ways of generating the two objects, with 20 random seeds each:

| The generated objects | Seeds that found the bug, 100 inputs each | 10,000 inputs each |
| --- | --- | --- |
| Any object: `fc.object()` | 1 of 20 | 18 of 20 |
| Any keys, any values: `fc.dictionary(fc.string(), fc.anything())` | 0 of 20 | 20 of 20 |
| Three possible keys, whole numbers as values | 0 of 20 | 0 of 20 |
| Three possible keys, a whole number or `undefined` | 2 of 20 | 20 of 20 |

The default is 100 inputs, and with it we would almost always have missed the bug. The third row never finds it, because the bug needs `undefined` and that generator can't produce one. With 10,000 inputs the last one found it every time, and reduced it to `{ a: undefined }` against `{ c: undefined }`.

So a property test has a hole of the same shape. It can't show you an input that its generator leaves out, and it passes without saying so. A person who reads the function and asks "what if the key isn't there?" can find the bug too. [Another post](tanstack-oracles.md) looks at a framework built on generated inputs.

## Where the two tools differ

**What you get back.** Stryker gives a score and a list of survivors, in a clear HTML report. By default it stops at the first failing test for each mutant, which is fast, and enough when the question is *whether* something notices. Variance Authority continues, and names every test that noticed and every test that did not. For the comparison `a[key] !== b[key]` with its operator reversed, it names two of the function's four tests as the ones that noticed. You need that list to decide that a test repeats another one. You don't need it to judge a file.

**What gets changed.** Stryker has a long catalogue of mutations, refined over years. Variance Authority has fewer kinds of break, and applies them to regions that its [execution record](../execution-record.md) says a test ran.

**How long it takes.** Stryker took three seconds for this function. Variance Authority took nine seconds for the whole file, 228 breaks, so the two times can't be compared. We saw one clear difference in our November runs of other files: on one full of retries and timers, Stryker finished in a minute and a half, and Variance Authority had no answer after five minutes.

## What Stryker does better

- **It copes with code that hangs.** Mutants in retry loops often never finish, and Stryker handles them. Ours had trouble.
- **It supports more.** Several test runners, a wide set of mutators, sister projects for C# and Scala, and a dashboard.
- **Its result is easy to track.** One number per file is imperfect, and it fits in a CI check.

If you want to know how well the tests of a module notice damage to it, use Stryker. `variance proves` is more useful when you already have a record and the question is about the tests themselves, as in [own fewer tests](../own-fewer-tests.md).

Whichever you use, a perfect score is a good moment to read the function once more and ask which input is missing.

## How this was run

Run on 16 December 2026, on an M4 Max with 14 cores and 64 GB.

- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, before the fix, with [Vitest](https://vitest.dev) 4.1.2. StrykerJS 10.1.1 with its Vitest runner, per-test coverage and concurrency 4. Variance Authority 0.39.0, built from source.
- Both were judged by one test file, `utils.test.tsx`, with 80 tests. We did not check whether a test elsewhere in the suite would have caught the bug.
- The eleven fixes are later `fix` commits in TanStack Query that change one of five source files of `query-core`, without those that change only types or lint rules. That comparison was made in November 2026, on the same machine while it was busy, with a development build of Variance Authority.
- fast-check 4.11.0, with seeds 1 to 20. The property ran against the function as shown above, outside the repository.
