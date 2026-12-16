# How can every line be tested, and the bug still be there?

Here is a function from [TanStack Query](https://tanstack.com/query). It is a dozen lines long, its tests run all of them, and for [more than two years](https://github.com/TanStack/query/commit/61f4d747883ce67cf4edcc65f9a7693fa2bc7b6a) it contained a bug. We also did something stricter than counting lines: we damaged the function in 16 ways, and the tests noticed every time. They still did not know about the bug. This post shows the trick of damaging code on purpose, why it is a good trick, and the kind of mistake it can't show you.

```js
// Are these two objects equal?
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

The bug is in there. Try to find it before you read on.

## Testing the tests

Suppose a test runs a line and then checks nothing. The line counts as covered, and the test would pass whatever the line did. How do you find out whether a test is paying attention?

Break the code and see if it complains. Turn `!==` into `===` and run the tests. If one fails, somebody was watching that line. If all of them pass, nobody was.

A tool can do this all day. [StrykerJS](https://stryker-mutator.io) makes one small change, runs the tests, puts the code back and makes the next change. Each changed version is called a mutant. A mutant that makes a test fail is killed, and one that nobody notices has survived.

```text
if (!b || …)            →   if (false)             killed
… !== keys(b).length    →   … === keys(b).length   killed
a[key] !== b[key]       →   a[key] === b[key]      killed
return true             →   return false           killed
```

For our function it made 16 mutants, and the tests killed all of them. The score is 100%.

## The bug

```js
shallowEqualObjects({ id: 1, error: undefined }, { id: 1, data: undefined })
// true
```

Go through it by hand. Both objects have two keys, so the first check lets them pass. `id` is 1 in both. The next key of `a` is `error`, and its value is `undefined`. What is `b.error`? There is no such key, and JavaScript answers a question about a missing key with `undefined`. The two values are equal. The function says yes to two objects that are different.

The [repair](https://github.com/TanStack/query/pull/10777) is one more condition, which asks whether `b` has this key at all. In short:

```diff
-    if (a[key] !== b[key]) {
+    if (!hasOwn.call(b, key) || a[key] !== b[key]) {
```

## Why 16 mutants did not help

A mutant is made from a line that exists. You can damage `a[key] !== b[key]`, because it is there. The bug was a question that nobody asked, and there is nothing to damage in a line that was never written.

So the score answers "if somebody damaged this code in one of these small ways, would we know?" The answer here is yes, and that is worth having. It does not answer "is this code right?", and the number 100 looks very much like an answer to both.

This is not a rare case. We took eleven other bug repairs from the same package and went back to the code before each one. Five were of this kind: a situation that nobody had considered. `null` for a page. An array compared with an object. A retry cancelled while it waits. In three of the five, every mutant at that place was killed.

## Let the computer choose the inputs

A person chose the examples in the tests, and did not think of this one. So let a person say only what "equal" means, and let the computer choose the examples. Two equal objects have the same keys, with the same values. You can say that without knowing about any bug. The first half of it is our rule:

> If the function says two objects are equal, they have the same keys.

Now generate objects, and look for a pair that breaks the rule. [fast-check](https://fast-check.dev) does this for JavaScript:

```js
import fc from 'fast-check'

const keys = (object) => Object.keys(object).sort().join()
const anObject = fc.dictionary(
  fc.constantFrom('a', 'b', 'c'),                    // the names
  fc.oneof(fc.integer(), fc.constant(undefined)),    // the values
)

fc.assert(
  fc.property(anObject, anObject, (a, b) =>
    !shallowEqualObjects(a, b) || keys(a) === keys(b)),
  { numRuns: 10_000 },
)
```

We tried four ways to generate the objects, each with 20 different random seeds:

| What we generated | Found the bug, 100 tries each | 10,000 tries each |
| --- | --- | --- |
| `fc.object()`, the ready-made generator | 1 of 20 | 18 of 20 |
| Random names, with any kind of value | 0 of 20 | 20 of 20 |
| Names `a`, `b`, `c`, with whole numbers | 0 of 20 | 0 of 20 |
| Names `a`, `b`, `c`, with whole numbers or `undefined` | 2 of 20 | 20 of 20 |

Read the third row again. Ten thousand tries, twenty times over, and nothing, and it would be nothing after a billion. The bug needs an `undefined`, and that generator doesn't make any. It is the same trap: **the missing case can be missing from the generator too**, and the test is green and does not mention it.

When fast-check finds a pair that breaks the rule, it makes it as small as it can. From the last row we got `{ a: undefined }` and `{ c: undefined }`. Compare that with the example above. It is the bug with everything else removed.

## Where it stops working

- **The rule** has to be right, and about the right thing. A rule about values alone would not have found missing keys.
- **Mutants** can't show code that is missing. Sometimes a mutant nearby survives and leads you to it: two of our five places had survivors.
- **Generated inputs** can't show a case that the generator leaves out. 100 tries, which is the default, found almost nothing here.
- **Coverage** shows less than either. It says that a line ran, and not that anybody looked at the result.

What is left is a question for a person: which input did nobody think of? Start with the small ones: nothing, an empty list, `undefined`, a name that isn't there, the same thing twice.

## Try it

Choose a short function that you trust. Write one rule about it that is true for every input, and write a generator that includes `undefined` and empty values. Set the number of tries to 10,000.

## How this was run

Run on 16 December 2026.

- [TanStack Query fork](https://github.com/Variance-Authority/tanstack-query-example) at `9cacdddf8`, before the repair, with [Vitest](https://vitest.dev) 4.1.2 and StrykerJS 10.1.1. One test file judged the function, with 80 tests. We did not check whether a test elsewhere would have caught the bug.
- The code above has its types removed, and the four mutants and the repair are shortened for reading.
- The eleven repairs are later fixes in five source files of `query-core`, without those that change only types or lint rules. We ran that comparison in November 2026.
- fast-check 4.11.0, seeds 1 to 20, against the function as shown.
