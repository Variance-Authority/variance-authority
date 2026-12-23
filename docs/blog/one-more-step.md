# The chair that doesn't exist

A coverage report colours the lines that your tests have run. Suppose that everything in it is green, every line and both sides of every `if`. There is still a place where a bug can hide, and the report can't colour it, because it isn't a line. It is an *order*: do this, then that, then this again. The order matters because each step leaves something behind, and the next step starts from there.

We know of a bug that hid there for five years. It lived in [mnemonist](https://github.com/Yomguithereal/mnemonist), a library of ways to store things in JavaScript, and it was one character long. In this post we look at how the thing is built, do six steps by hand to see the bug happen, and then let a computer walk around in it at random. The walks find it in a moment or they never find it, depending on one word that we give them or forget.

## Three chairs in a circle

Think of a waiting line for three people. New people join at the end, and the first in line is served and leaves. How would you keep such a line in a computer?

You could put three chairs in a row, but then, whenever the first person leaves, everybody has to stand up and move one chair forward. With three people it's nothing, and with a million it's all you do.

So you leave everybody sitting, and remember two numbers instead: at which chair the line *starts*, and how many people are in it. When the first one leaves, the start moves to the next chair. When somebody joins and the last chair is taken, they go around to chair 0, if that is free. The row of chairs has become a circle, which is called a ring buffer, and it is everywhere: in sound cards, in networks, in keyboards.

There is one little calculation in it that has to be right, and that is where the last person sits.

```text
place of the last one  =  start + how many − 1
```

With three chairs, if the line starts at chair 1 and has three people in it, the last one is at 1 + 3 − 1 = 3. But there is no chair 3, because the chairs are 0, 1 and 2. So the rule is that if you go past the end, you subtract the number of chairs, and since 3 − 3 = 0, they sit on chair 0.

This is the function in the library that looks at the last one:

```js
peekLast() {
  if (this.size === 0) return
  let index = this.start + this.size - 1

  if (index > this.capacity)
    index -= this.capacity

  return this.items[index]
}
```

Read the second `if` again with three chairs in mind. Place 4 is more than 3, so it goes around to chair 1, which is right. Place 2 isn't, so it stays where it is, and that is right too. Place 3 is not more than 3, so it also stays, on a chair that doesn't exist. It must be `>=`, which is a difference of one character.

## Six steps to meet it

You would think that a bug of one character is easy to meet, so let us try to meet it.

| Step | Chairs | Starts at | How many | Place of the last |
| --- | --- | --- | --- | --- |
| `push(a)` | a · · | 0 | 1 | 0 |
| `push(b)` | a b · | 0 | 2 | 1 |
| `push(c)` | a b c | 0 | 3 | 2 |
| `shift()`, and `a` leaves | · b c | 1 | 2 | 2 |
| `push(d)`, around to chair 0 | d b c | 1 | 3 | **3** |
| `peekLast()` | d b c | 1 | 3 | 3, and it says `undefined` |

`d` is sitting quietly on chair 0. Nobody lost it, but this function, asked at this moment, looks at a chair that isn't there.

It takes so many steps because, while the line starts at chair 0, the last place can never be more than 2. The start has to move first, and when only `push` and `shift` are allowed, that means somebody must leave from the front, after which the line is shorter and must be filled up again. There is no single call that goes wrong. `peekLast` is wrong only after a certain past.

With three chairs and somebody in the line, it can be in nine different situations, because it starts at 0, 1 or 2 and has 1, 2 or 3 people. We tried all nine, and in two of them `peekLast` is wrong.

## The tests had been everywhere

The library had tests for this, and they called `peekLast` five times. We measured what they visited:

| The question in the code | Yes | No |
| --- | --- | --- |
| Is the line empty? | 1 time | 4 times |
| Is the place past the end? | 1 time | 3 times |

That is both sides of both questions. Every way through this function had been walked, and each time the answer was correct. Nor can you say that nobody thought about going around the circle, because there is a test called *should handle tricky situations*, with six chairs, and it asks for place 8, which is past the end and goes around to chair 2. It was a good test, two places away from the bug. Nobody asked for place 6.

Coverage marks the places where you have been, and here everybody had been everywhere. What was missing was to arrive there *in this state*.

**A branch has two sides. The state in which you reach it can have a million.**

## Let the computer walk

Nobody writes a test for every order of steps, since with four kinds of step and twelve steps in a row there are more than 16 million orders. A computer, however, is happy to walk at random all day, if we tell it two things. The first is *which steps exist*, and the second is *what must always be true*, because somebody has to notice when things go wrong.

For the second there is a beautiful trick. JavaScript already has a slow and simple thing that does the same as our clever ring, and it is an ordinary array. So we do every step twice, once to the ring and once to the array, and compare the answers, which must always agree. Such a simple twin is called a *model*.

```js
function step(name, ring, array, value) {
  if (name === 'push') return [ring.push(value), array.push(value)]
  if (name === 'peekLast') return [ring.peekLast(), array.at(-1)]
  return [ring[name](), array[name]()]
}

// in a walk, after every step, the two answers must be equal
```

We used [fast-check](https://fast-check.dev) to make the walks, with up to twelve steps each, three chairs, 1,000 walks at a time and five different random starts. The first list of steps that we gave it was `push`, `pop` and `peekLast`. (`pop` takes the last one out.) It seems a sensible list: add something, remove something, look.

All 5,000 walks passed, and the bug was in the code the whole time.

We wanted to know whether that was bad luck, so we stopped walking at random and tried *every* walk with these three steps, up to twelve long. There are 797,160 of them, and all of them passed. It wasn't luck, then, because from here the bug can't be found at all. So we added one word to the list, `shift`, which takes out the first one:

| The steps a walk may use | Result |
| --- | --- |
| `push`, `pop`, `peekLast` | All 5,000 walks passed |
| The same, and `shift` | Failed every time, after 85 to 596 walks |
| The same, and `unshift` in place of `shift` | Failed every time, after 1 to 9 walks |

(`unshift` lets somebody in at the front. When the ring is full we skip the `push` and the `unshift`, because the array, its twin, is never full.)

Now that you know the chairs, you can see why. `push` and `pop` work only at the end of the line, so the start never moves from chair 0, and only a step that touches the front can move it. Without one, the computer walked around 5,000 times in the same third of the building, and reported that the building was in order.

The same thing happens to people. If you don't think of `shift`, you don't write a test with it, and then you leave it out of the list for the same reason. **Random steps find only the routes that your list of steps allows.**

## From a wild walk to a small one

When a walk fails, it may be long and silly: push, pop, pop, look, push, push, shift, look, push, and so on. The tool then tries to remove steps, one after another, for as long as the walk still fails, and what is left is what matters. This is called shrinking, and it gave us this:

```text
push  push  shift  push  push  peekLast
```

Two come, one goes, two come, look. That is six steps, of which not one can be left out, and it is the story from the table above in another order. With `unshift` it is even shorter, only three steps: `unshift`, `push`, `peekLast`. Somebody who comes in at the front, when the line starts at chair 0, goes backwards around the circle and sits on chair 2, so the line now starts there, and the next one who joins at the end has to go around.

A small example like this is worth more than the news that something is wrong, because you can take a pencil and draw it.

## Everything that remembers

You may never write a ring buffer. But you certainly have things that remember: a shopping cart, a connection, a form with several pages, a player that can play and pause. Each has a few steps, each step is simple, and tests look at each of them, usually starting from a fresh one.

The bugs are in the past of the thing. Log out, and log in as somebody else. Cancel the payment, and pay again. Close the window while it is still loading, and open it.

You can walk there too, because the steps are simply what a user can do. The rule doesn't have to be a perfect twin either, and a small one is enough: the total is never negative, or after logging out no name is on the screen, or what you deleted doesn't come back.

## Where it stops working

- **Somebody has to know the truth.** Here an array knew it. Often there is no simple twin, and then you need a rule that is always true. If you can't say one, the walk has nothing to check.
- **The steps must be real.** If a walk does something that no user can do, you will repair bugs that nobody has.
- **The size matters.** We used three chairs, and with three you get around the circle in a few steps. With a thousand, our list with `shift` would need more than a thousand steps. Make the thing small, so that the walk can reach its edges.
- **There was a shorter way.** If you see `>` next to a size, try the exact number. A test with place 6 for six chairs would have found this bug without any walking, if somebody had known where to look.
- **Passing proves little.** 5,000 green walks can mean that it works, or that your list is too short, so look at what the walks visited. With our first list, the last place was never 3, not once.

## Try it

Find something in your code that can be closed, stopped, cancelled or emptied. Then find the test that does it, and see what the test does next. Usually it ends there. Add one line after the end that opens it again, or fills it again, whatever the thing was made for, and look.

If you want to go further, write down all the steps that your thing allows, really all of them, and compare the list with your tests. A step that no test combines with another step is a good place to begin.

## How this was run

Run on 16 December 2026, on mnemonist at 0.39.7, the last version with the bug.

- The class is `FixedDeque`. The bug came in January 2019, was [reported](https://github.com/Yomguithereal/mnemonist/issues/223) in January 2024 for a class that uses the same code, and was [repaired](https://github.com/Yomguithereal/mnemonist/commit/13371a6273ef30b08523e00bdb5b0e4d43701db8) two weeks later, in 0.39.8. With the repair, all the walks pass.
- The code is shown in newer JavaScript than the original.
- fast-check 4.11.0, seeds 1 to 5. Over 200 seeds with `shift`, half of them had failed after 100 walks, and all of them within 1,000.
- The coverage is from [nyc](https://github.com/istanbuljs/nyc) 18.0.0 and the library's own test file for this class. It is about `peekLast` only. Its neighbour `get` had the same mistake, and there the tests had never gone around the circle.
