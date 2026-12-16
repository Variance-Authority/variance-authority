# The tests visit every branch. Where can a bug hide?

A coverage report colours the lines that your tests have run. Suppose that everything is green, every line and both sides of every `if`. There is still a place for a bug to hide, and the report can't colour it, because it isn't a line. It is an *order*: do this, then that, then this again. The order matters because each step leaves something behind, and the next step starts from there.

Here is one that hid there for five years. It is in [mnemonist](https://github.com/Yomguithereal/mnemonist), a library of ways to store things in JavaScript. We will look at how the thing is built, do six steps by hand, see the bug happen, and then let a computer walk around in it at random. The walks find it in a moment, or never. It depends on one word that we give them or forget.

## A queue that runs in a circle

Think of a waiting line for three people. New people join at the end, and the first in line is served and leaves. How would you keep such a line in a computer?

You could use three chairs in a row. But when the first person leaves, everybody has to stand up and move one chair forward. With three people it's nothing. With a million it's all you do.

So leave everybody sitting, and remember two numbers instead: at which chair the line *starts*, and how many people are in it. When the first one leaves, the start moves to the next chair. When somebody joins and the last chair is taken, they go around to chair 0, if that is free. The row of chairs has become a circle. This is called a ring buffer, and it is everywhere: in sound cards, in networks, in keyboards.

There is one little calculation in it that has to be right. Where does the last person sit?

```text
place of the last one  =  start + how many − 1
```

With three chairs, if the line starts at chair 1 and has three people in it, the last one is at 1 + 3 − 1 = 3. There is no chair 3. The chairs are 0, 1 and 2. So the rule is: if you go past the end, subtract the number of chairs. 3 − 3 = 0. They sit on chair 0.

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

Read the second `if` again with three chairs. Place 4 is more than 3, so it goes around to chair 1. Right. Place 2 isn't, so it stays. Right. Place 3 is not more than 3. It stays, and there is no chair 3.

It must be `>=`. One character.

## Six steps

A bug of one character should be easy to meet. Let us try to meet it.

| Step | Chairs | Starts at | How many | Place of the last |
| --- | --- | --- | --- | --- |
| `push(a)` | a · · | 0 | 1 | 0 |
| `push(b)` | a b · | 0 | 2 | 1 |
| `push(c)` | a b c | 0 | 3 | 2 |
| `shift()`, and `a` leaves | · b c | 1 | 2 | 2 |
| `push(d)`, around to chair 0 | d b c | 1 | 3 | **3** |
| `peekLast()` | d b c | 1 | 3 | 3, and it says `undefined` |

`d` is sitting quietly on chair 0. It wasn't lost. But this function, asked at this moment, looks at a chair that doesn't exist.

Why so many steps? While the line starts at chair 0, the last place can never be more than 2. So the start has to move first. When only `push` and `shift` are allowed, somebody must leave from the front. Then the line is shorter, and must be filled up again. There is no single call that goes wrong. `peekLast` is wrong only after a certain past.

With three chairs, the line can be in nine different situations when somebody is in it: it starts at 0, 1 or 2, and has 1, 2 or 3 people. We tried all nine. In two of them `peekLast` is wrong.

## What the green report said

The library had tests for this. They called `peekLast` five times. We measured what they visited:

| The question in the code | Yes | No |
| --- | --- | --- |
| Is the line empty? | 1 time | 4 times |
| Is the place past the end? | 1 time | 3 times |

Both sides of both. Every way through this function had been walked, and each time the answer was correct. The person who wrote these tests did think about going around the circle. There is a test called *should handle tricky situations*, with six chairs, and it asks for place 8. That is past the end, and goes around to chair 2. Nobody asked for place 6.

Coverage marks the places where you have been. Here everybody had been everywhere. What was missing was to arrive there *in this state*.

**A branch has two sides. The state in which you reach it can have a million.**

## Let the computer walk

Nobody writes a test for every order of steps. With four kinds of step and twelve steps in a row there are more than 16 million orders. But a computer can walk at random all day, if we tell it two things.

The first is *which steps exist*. The second is *what must always be true*, because somebody has to notice when things go wrong.

For the second there is a beautiful trick here. JavaScript already has a slow and simple thing that does the same as our clever ring: an ordinary array. So do every step twice, once to the ring and once to the array, and compare the answers. They must always agree. Such a simple twin is called a *model*.

```js
function step(name, ring, array, value) {
  if (name === 'push') return [ring.push(value), array.push(value)]
  if (name === 'peekLast') return [ring.peekLast(), array.at(-1)]
  return [ring[name](), array[name]()]
}

// in a walk, after every step, the two answers must be equal
```

We used [fast-check](https://fast-check.dev) to make the walks: up to twelve steps each, three chairs, 1,000 walks at a time, five different random starts.

The first list of steps that we gave it was `push`, `pop` and `peekLast`. (`pop` takes the last one out.) It seems a sensible list: add something, remove something, look.

All 5,000 walks passed. The bug was in the code the whole time.

Was it bad luck? We wanted to know, so we stopped walking at random and tried *every* walk with these three steps, up to twelve long. There are 797,160. All of them passed. It wasn't luck. It can't be found from here.

Then we added one word to the list, `shift`, which takes out the first one:

| The steps a walk may use | Result |
| --- | --- |
| `push`, `pop`, `peekLast` | All 5,000 walks passed |
| The same, and `shift` | Failed every time, after 85 to 596 walks |
| The same, and `unshift` in place of `shift` | Failed every time, after 1 to 9 walks |

(`unshift` lets somebody in at the front. When the ring is full we skip the `push` and the `unshift`, because the array, its twin, is never full.)

You can see why, now that you know the chairs. `push` and `pop` work only at the end of the line. The start never moves from chair 0. Only a step that touches the front can move it. Without one, the computer walked around 5,000 times in the same third of the building, and reported that the building is in order.

It is the same thing that happens to people. If you don't think of `shift`, you don't write a test with it. And then you forget it in the list for the same reason. **Random steps find only the routes that your list of steps allows.**

## From a wild walk to a small one

When a walk fails, it may be long and silly: push, pop, pop, look, push, push, shift, look, push… The tool then tries to remove steps, one after another, and keeps the walk as long as it still fails. What is left is what matters. This is called shrinking. It gave us this:

```text
push  push  shift  push  push  peekLast
```

Two come, one goes, two come, look. Six steps. Not one can be left out, and it is the story from the table above in another order. With `unshift` it is even shorter, three steps: `unshift`, `push`, `peekLast`. Somebody who comes in at the front, when the line starts at chair 0, goes backwards around the circle and sits on chair 2. Now the line starts there, and the next one who joins at the end has to go around.

A small example like this is worth more than the fact that something is wrong. You can take a pencil and draw it.

## Not only rings

You may never write a ring buffer. But you certainly have things that remember: a shopping cart, a connection, a form with several pages, a player that can play and pause. Each has a few steps, and each step is simple, and tests look at each of them, usually starting from a fresh one.

The bugs are in the past of the thing. Log out, and log in as somebody else. Cancel the payment, and pay again. Close the window while it is still loading, and open it.

There, too, you can walk. The steps are what a user can do. And the rule doesn't have to be a perfect twin. A small one is enough: the total is never negative. After logging out, no name is on the screen. What you deleted doesn't come back.

## Where it stops working

- **Somebody has to know the truth.** Here an array knew it. Often there is no simple twin, and then you need a rule that is always true. If you can't say one, the walk has nothing to check.
- **The steps must be real.** If a walk does something that no user can do, you will repair bugs that nobody has.
- **The size matters.** We used three chairs. With three, you get around the circle in a few steps. With a thousand, our list with `shift` would need more than a thousand steps. Make the thing small, so that the walk can reach its edges.
- **There was a shorter way.** If you see `>` next to a size, try the exact number. A test with place 6 for six chairs would have found this bug without any walking, if somebody had known where to look.
- **Passing proves little.** 5,000 green walks can mean that it works, or that your list is too short. Look at what the walks visited. With our first list, the last place was never 3, not once.

## Try it

Find something in your code that can be closed, stopped, cancelled or emptied. Find the test that does it, and see what the test does next. Usually it ends there.

Add one line after the end: open it again, or fill it again, whatever the thing was made for. Then look.

If you want to go further, write down all the steps that your thing allows, all of them, in a list. Then compare the list with your tests. A step that no test combines with another step is a good place to begin.

## How this was run

Run on 16 December 2026, on mnemonist at 0.39.7, the last version with the bug.

- The class is `FixedDeque`. The bug came in January 2019, was [reported](https://github.com/Yomguithereal/mnemonist/issues/223) in January 2024 for a class that uses the same code, and was [repaired](https://github.com/Yomguithereal/mnemonist/commit/13371a6273ef30b08523e00bdb5b0e4d43701db8) two weeks later, in 0.39.8. With the repair, all the walks pass.
- The code is shown in newer JavaScript than the original.
- fast-check 4.11.0, seeds 1 to 5. Over 200 seeds with `shift`, half of them had failed after 100 walks, and all of them within 1,000.
- The coverage is from [nyc](https://github.com/istanbuljs/nyc) 18.0.0 and the library's own test file for this class. It is about `peekLast` only. Its neighbour `get` had the same mistake, and there the tests had never gone around the circle.
