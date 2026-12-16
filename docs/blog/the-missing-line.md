# How can every line be tested, and the bug still be there?

Here is a function with five lines that do something. Its tests ran all five. We then broke the function on purpose in seven ways, and the tests noticed six of them. By every measure we have, it is a well tested function. It had a bug for 715 days.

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

It is from [es-toolkit](https://es-toolkit.dev), a library of small helpers for JavaScript, and we took the types out for reading. `at(list, places)` picks the items at some places, and `splice(place, 1)` takes one item out of the list. The places are sorted from the largest down, because taking out an item moves everything behind it.

Try to find the bug before you read on. This post goes through the ways people use to find such a thing: counting lines, breaking the code on purpose, and letting the computer invent the examples. Each of them misses this bug in its own way, and the last one finds it, after we make one small change.

## Try some inputs yourself

```js
const list = [10, 20, 30, 40, 50]
pullAt(list, [1, 3])     // returns [20, 40]
list                     // [10, 30, 50]
```

That is right. Now, in JavaScript a place can also be counted from the end: `-1` is the last one, `-2` the one before it. Both `at` and `splice` understand this.

```js
const list = [10, 20, 30, 40, 50]
pullAt(list, [-1, -2])   // returns [50, 40]
list                     // [10, 20, 40]      it should be [10, 20, 30]
```

It gave us 40, and 40 is still in the list. And 30 is gone, without a word.

Walk through it. Sorted from the largest down, the places are `-1`, then `-2`. First we take out the last item, 50. The list is now 10, 20, 30, 40. Then we take out the second from the end. That was 40 a moment ago. Now it is 30.

The sorting was there to prevent exactly this. It works for places counted from the front, because taking something from the end doesn't move what is before it. For places counted from the end, everything moves. [The repair](https://github.com/toss/es-toolkit/pull/1613) is to turn them into ordinary places before sorting:

```diff
-  new Set(places.slice().sort((x, y) => y - x))
+  new Set(places.map((p) => (p < 0 ? p + list.length : p)).sort((x, y) => y - x))
```

## First measure: which lines ran

The function has seven tests. A coverage tool puts a counter on each line, runs them, and reports: 5 lines of 5. There is no `if`, so there are no branches to miss either. The report is green.

The report is also true. Every line ran. Coverage answers the question "is there a line that no test has ever visited?", and the answer is no. It is a good question to ask about a thousand files at once, because where the answer is yes, you know for certain that nobody is looking.

But to visit isn't to look. A test could call `pullAt`, ignore what comes back, and every line would be green.

## Second measure: break it and see

How do you find out whether a test is paying attention? Break the code, and see if somebody complains.

Take out the line with `splice`, and run the tests. If one fails, somebody was watching that line. If they all pass, nobody was. Put the line back, and break the next thing.

A tool can do this all day. [StrykerJS](https://stryker-mutator.io) reads your code and makes one small change at a time. Each changed version is called a mutant. If a test fails, the mutant is killed. If nobody notices, it has survived.

```text
sort((x, y) => y - x)     →   no sorting at all       killed
y - x                     →   y + x                   killed
for (…) { splice }        →   for (…) { }             killed
places.slice()            →   places                  survived
```

These are four of them. It made seven in all, and the tests killed six. This is a much stronger statement than "every line ran". It says that the sorting is checked, the direction of the sorting is checked, and the removal is checked.

The one that survived is interesting for a minute. Without `slice()`, the function would sort the caller's own list of places, which is rude, and no test looked at that. We wrote a test for it. Now it was seven of seven, 100%, and the bug was still there.

### Why breaking the code didn't help

A mutant is made from something that is in the code. You can damage `y - x`, because it is there. The bug is that nobody asked "what if the place is negative?" That question isn't in the code. There is nothing to damage in a line that was never written.

So the score answers the question "if somebody damaged this code in a small way, would we know?" Here it is yes, and that is worth having, because somebody will. It doesn't answer "is this code right?" And the number 100 looks very much like an answer to both.

**A test suite can be a perfect guard of a program that is wrong.**

## Third measure: let the computer choose the inputs

The seven tests have something in common. A person chose the numbers in them. Somebody who thinks in the same way wrote the function, and didn't think of a list that gets shorter while somebody counts from its end. Why would they come to mind in the test?

So don't choose. Let the computer invent thousands of lists and places. But then who says what the right answer is? You can't write down thousands of them.

You don't need the answer. You need a *rule*, something that is true for every input. Look for what must never happen. For `pullAt` there is a simple one. It moves things from one pile to another, and nothing may be lost on the way:

> Every item is either still in the list or was handed back to you, and never both.

In our example 40 was in both piles, and 30 in neither. Now write the rule with [fast-check](https://fast-check.dev), which invents the inputs:

```js
import fc from 'fast-check'

const anyPlaces = fc.array(fc.integer({ min: 0, max: 4 }))

fc.assert(fc.property(anyPlaces, (places) => {
  const list = [10, 20, 30, 40, 50]
  const removed = new Set(pullAt(list, places))
  return [10, 20, 30, 40, 50].every((item) => list.includes(item) !== removed.has(item))
}))
```

We ran it twenty times, with a different random start each time. It tried 100 inputs each time, and found nothing.

Do you see why? We told it to choose places from 0 to 4.

### The same hole, in another place

Somebody had already reported this bug, so we knew the answer. Let us play it honestly, as somebody who doesn't. You write 0 to 4, because a list of five has the places 0 to 4. Or you remember the negative ones and allow them, but you think of `pullAt` as taking out *one* item, so you let the computer choose one place at a time. Or you allow both. Here is what each idea finds:

| What we let it invent | Found the bug |
| --- | --- |
| Any number of places, from 0 to 4 | 0 of 20 runs |
| At most one place, from -5 to 4 | 0 of 20 runs |
| Any number of places, from -5 to 4 | 20 of 20 runs, in ten tries or fewer |

The second row is the cruel one. Negative places are allowed, the rule is right, and it would still find nothing after a billion tries. With one place, nothing has moved yet when it is used. The bug needs two places, and the second must be a negative one.

This is the lesson of the whole post in another form. The person who writes the function forgets a case. The person who writes the test forgets the same case. And the person who writes the *generator* of random inputs can forget it too. The tool is very patient, and it looks only where you let it.

When it does find something, it helps you. It doesn't show you the first wild input that broke the rule. It tries to make it smaller, again and again, as long as the rule stays broken, and shows you the smallest it could find.

## After the repair

The library repaired the function and added three tests. We measured again: 5 of 5 lines, both sides of the new condition, and 12 mutants of 12 killed. Full marks, without exceptions.

Then we opened the generator a little more, and allowed places that don't exist, down to -10. It broke the rule in 20 runs of 20, and made the input as small as it could: a single place, `-6`, in a list of five. Here is the same thing in a list of three, which is easier to follow:

```js
const list = [10, 20, 30]
pullAt(list, [-5])       // returns [undefined]
list                     // [10, 30]
```

There is no place -5 in a list of three. The function says so, it hands back `undefined`, and then it removes 20. The new line adds the length once: -5 + 3 is -2, and -2 is still a place counted from the end.

It is the same story a second time. A question that nobody asked, in the line that was written to answer the last one. And again every number was perfect.

Is it a bug? Nobody in their right mind asks for place -5. But somebody's program might calculate it. Somebody [reported it](https://github.com/toss/es-toolkit/pull/2224), and closed the report when no review came. So we can tell you what the function does, and not what its authors think of it.

## What each one is good for

| | It answers | It can't see |
| --- | --- | --- |
| Covered lines | Is there code that no test visits? | Whether anybody looked |
| Mutants | If this code were damaged, would we know? | Code that should be there and isn't |
| Random inputs | Is there an input that breaks this rule? | Inputs you didn't allow, and rules you didn't write |

They aren't three grades of the same thing. Each shows a hole the others don't. And under all three there is a question that no tool asks for you: *what did nobody think of?*

There are good places to begin. Nothing at all. An empty list. A negative number. A number that is too large. The same thing twice. Two of something, where you tested one.

## Where it stops working

- **The rule has to be right.** Ours says nothing about the order of what is left. If `pullAt` turned the list around, our rule would be happy.
- **Not every function has a simple rule.** For one that moves things, sorts them, or turns them into something and back, it is easy. For "show the right message" it is hard.
- **Mutants cost time.** Each one is another run of the tests. For seven, you don't notice. For a whole project it can be a night.
- **Some mutants can't be killed**, because the damaged code does the same as the good one. [Another post](what-counts-as-a-change.md) has an example that fooled us.

## Try it

Choose a short function that you trust. Write one rule about it that is true for every input. Then write the generator, and before you run it, read it once more with one question: which inputs have I just forbidden?

Allow them. If the rule breaks, decide whether the function is wrong or the input is silly. Both answers are useful, and after that you know where your function ends.

## How this was run

Run on 16 December 2026, on [es-toolkit](https://github.com/toss/es-toolkit) at `658bc937`, the commit before the repair, and at `6d186257`, the repair.

- [Vitest](https://vitest.dev) 4.1.10, StrykerJS 10.1.1, and fast-check 4.8.0, with seeds 1 to 20 and its default of 100 tries. With 10,000 tries the zeros stayed zeros.
- The four mutants in the listing are shortened. There were three more.
- The bug came into the library on 31 August 2024, and was repaired 715 days later. The repair is in version 1.51.0.
- The numbers are for the one test file that is about `pullAt`.
