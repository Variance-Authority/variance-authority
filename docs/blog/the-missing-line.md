# Full marks for a broken function

Here is a function with five lines that do something, and seven tests that run all five of them. When we broke it on purpose in seven ways, the tests noticed six, and once we had added one more test they noticed all seven. If functions got school reports, this one would have it framed on the wall. It also had a bug, which lived in it quite happily for 715 days.

```ts
// Remove the items at these places from the list, and return them.
export function pullAt(list, places) {
  const removed = at(list, places)
  const sorted = new Set(places.slice().sort((x, y) => y - x))

  for (const place of sorted) {
    list.splice(place, 1)
  }

  return removed
}
```

It comes from [es-toolkit](https://es-toolkit.dev), a library of small helpers for JavaScript, and we took the types out for reading. `at(list, places)` picks the items at some places, and `splice(place, 1)` takes one item out of the list. The places are sorted from the largest down, because taking out an item moves everything behind it.

Try to find the bug before you read on. We will then go looking for it with everything people normally use: counting lines, breaking the code on purpose, and letting the computer invent the examples. Each of them misses it in its own way, and the last one finds it, after we make one small change.

## Thirty is gone

Let us begin by trying some inputs ourselves.

```js
const list = [10, 20, 30, 40, 50]
pullAt(list, [1, 3])     // returns [20, 40]
list                     // [10, 30, 50]
```

That is right. Now, in JavaScript a place can also be counted from the end, so that `-1` is the last one and `-2` the one before it, and both `at` and `splice` understand this.

```js
const list = [10, 20, 30, 40, 50]
pullAt(list, [-1, -2])   // returns [50, 40]
list                     // [10, 20, 40]      it should be [10, 20, 30]
```

It gave us 40, and yet 40 is still in the list, while 30 has disappeared without a word.

If you walk through it, you can see it happen. Sorted from the largest down, the places are `-1` and then `-2`. First we take out the last item, which is 50, and the list becomes 10, 20, 30, 40. Then we take out the second from the end, which was 40 a moment ago, and is 30 now.

The sorting was there to prevent exactly this, and for places counted from the front it does, because taking something from the end doesn't move what is before it. For places counted from the end, everything moves. [The repair](https://github.com/toss/es-toolkit/pull/1613) is to turn them into ordinary places before sorting:

```diff
-  new Set(places.slice().sort((x, y) => y - x))
+  new Set(places.map((p) => (p < 0 ? p + list.length : p)).sort((x, y) => y - x))
```

It is easy to see once you know. The question is what could have told somebody who didn't.

## Every line ran

The function has seven tests. A coverage tool puts a counter on each line, runs them, and reports 5 lines of 5, and since there is no `if`, there are no branches to miss either. The report is green, and it is also true. Coverage answers the question "is there a line that no test has ever visited?", and here the answer is no. It is a good question to ask about a thousand files at once, because wherever the answer is yes, you know for certain that nobody is looking.

But visiting isn't looking. A test could call `pullAt` and ignore what comes back, and every line would be just as green.

## Break it, and see who complains

To find out whether a test is paying attention, you break the code and see if anybody says something. Take out the line with `splice` and run the tests. If one fails, somebody was watching that line, and if they all pass, nobody was. Then you put the line back, and break the next thing.

A tool can do this all day. [StrykerJS](https://stryker-mutator.io) reads your code and makes one small change at a time, and each changed version is called a mutant. If a test fails, the mutant is killed, and if nobody notices, it has survived.

```text
sort((x, y) => y - x)     →   no sorting at all       killed
y - x                     →   y + x                   killed
for (…) { splice }        →   for (…) { }             killed
places.slice()            →   places                  survived
```

These are four of them. It made seven in all, and the tests killed six, which is a much stronger statement than "every line ran", because it says that the sorting is checked, and its direction, and the removal as well.

The survivor deserves a minute. Without `slice()` the function would sort the caller's own list of places, which is rude, and no test had looked at that. So we wrote a test for it, and the score became seven of seven, 100%, with the bug still sitting there.

### You can't damage a line that isn't there

A mutant is made from something that is in the code. You can damage `y - x`, because it exists. But the bug here is that nobody asked "what if the place is negative?", and that question isn't in the code, so there is nothing to damage. It lives in a line that was never written.

The score therefore answers one question, "if somebody damaged this code in a small way, would we know?" Here we would, and that is worth having, because sooner or later somebody will. It doesn't answer "is this code right?", and the trouble with the number 100 is that it looks very much like an answer to both.

**A test suite can be a perfect guard of a program that is wrong.**

## Let the computer choose the numbers

The seven tests have something in common, which is that a person chose the numbers in them. If the author of the function didn't think of a list that gets shorter while somebody counts from its end, there is no reason why such a list should come to mind while writing the tests.

So perhaps we shouldn't choose. We can let the computer invent thousands of lists and places, provided that somebody can say what the right answer is for each of them, and nobody is going to write down thousands of answers. Fortunately you don't need the answer, you need a *rule*, something that is true for every input, and the easiest way to find one is to ask what must never happen. `pullAt` moves things from one pile to another, and nothing may be lost on the way:

> Every item is either still in the list or was handed back to you, and never both.

In our example 40 was in both piles, and 30 was in neither. This is the rule written with [fast-check](https://fast-check.dev), which invents the inputs:

```js
import fc from 'fast-check'

const anyPlaces = fc.array(fc.integer({ min: 0, max: 4 }))

fc.assert(fc.property(anyPlaces, (places) => {
  const list = [10, 20, 30, 40, 50]
  const removed = new Set(pullAt(list, places))
  return [10, 20, 30, 40, 50].every((item) => list.includes(item) !== removed.has(item))
}))
```

We ran it twenty times, with a different random start each time and 100 inputs in every run, and it found nothing. Do you see why? We had told it to choose places from 0 to 4.

### The same hole, in another place

Somebody had already reported this bug, so we knew the answer all along. But play it honestly, as somebody who doesn't. You might write 0 to 4, because a list of five has the places 0 to 4. You might remember the negative ones and allow them, but think of `pullAt` as taking out *one* item, and so let the computer choose one place at a time. Or you might allow both. Here is what each idea finds:

| What we let it invent | Found the bug |
| --- | --- |
| Any number of places, from 0 to 4 | 0 of 20 runs |
| At most one place, from -5 to 4 | 0 of 20 runs |
| Any number of places, from -5 to 4 | 20 of 20 runs, in ten tries or fewer |

The second row is the cruel one. Negative places are allowed, the rule is right, and it would still find nothing after a billion tries, because with a single place nothing has moved yet when it is used. The bug needs two places, and the second must be a negative one.

So the person who writes the function forgets a case, the person who writes the test forgets the same case, and the person who writes the *generator* of random inputs is free to forget it a third time. The tool is endlessly patient, and it looks only where you let it. (When it does find something it is also very polite about it, because instead of showing you the first wild input that broke the rule, it makes that input smaller, again and again, for as long as the rule stays broken, and shows you the smallest it could find.)

## Full marks again

The library repaired the function and added three tests, and we measured again: 5 of 5 lines, both sides of the new condition, and 12 mutants of 12 killed. This time it was full marks without exceptions, and without any help from us.

Then we opened the generator a little more, and allowed places that don't exist, down to -10. It broke the rule in 20 runs of 20, and made the input as small as it could, which was a single place, `-6`, in a list of five. Here is the same thing in a list of three, where it is easier to follow:

```js
const list = [10, 20, 30]
pullAt(list, [-5])       // returns [undefined]
list                     // [10, 30]
```

There is no place -5 in a list of three. The function says so itself, by handing back `undefined`, and then it removes 20. The new line adds the length once, and -5 + 3 is -2, which is still a place counted from the end.

It is the same story a second time, a question that nobody asked, hiding in the very line that was written to answer the last one, with every number perfect again. Whether it is a bug is less clear. Nobody in their right mind asks for place -5, but somebody's program might calculate it. Somebody did [report it](https://github.com/toss/es-toolkit/pull/2224), and closed the report when no review came, so we can tell you what the function does, and not what its authors think of it.

## What each one is good for

After all this it would be easy to dismiss the numbers, and that would be a mistake, because each of them answers something. They just aren't three grades of the same thing:

| | It answers | It can't see |
| --- | --- | --- |
| Covered lines | Is there code that no test visits? | Whether anybody looked |
| Mutants | If this code were damaged, would we know? | Code that should be there and isn't |
| Random inputs | Is there an input that breaks this rule? | Inputs you didn't allow, and rules you didn't write |

Each shows a hole the others don't, and under all three lies a question that no tool asks for you, which is *what did nobody think of?* There are good places to begin: nothing at all, an empty list, a negative number, a number that is too large, the same thing twice, or two of something where you tested one.

## Where it stops working

- **The rule has to be right.** Ours says nothing about the order of what is left, so if `pullAt` turned the list around, our rule would be happy.
- **Not every function has a simple rule.** For one that moves things, sorts them, or turns them into something and back, it is easy. For "show the right message" it is hard.
- **Mutants cost time.** Each one is another run of the tests. For seven you don't notice, and for a whole project it can be a night.
- **Some mutants can't be killed**, because the damaged code does the same as the good one. [Another post](what-counts-as-a-change.md) has an example that fooled us.

## Try it

Choose a short function that you trust, and write one rule about it that is true for every input. Then write the generator, and before you run it, read it once more with a single question in mind: which inputs have I just forbidden?

Allow them. If the rule breaks, you will have to decide whether the function is wrong or the input is silly. Both answers are useful, because after that you know where your function ends.

## How this was run

Run on 16 December 2026, on [es-toolkit](https://github.com/toss/es-toolkit) at `658bc937`, the commit before the repair, and at `6d186257`, the repair.

- [Vitest](https://vitest.dev) 4.1.10, StrykerJS 10.1.1, and fast-check 4.8.0, with seeds 1 to 20 and its default of 100 tries. With 10,000 tries the zeros stayed zeros.
- The four mutants in the listing are shortened. There were three more.
- The bug came into the library on 31 August 2024, and was repaired 715 days later. The repair is in version 1.51.0.
- The numbers are for the one test file that is about `pullAt`.
