# Quadratic complexity: twice the data, four times the work

Quadratic code does four times the work when its data doubles, and a hundred
times the work when its data is ten times larger. It passes every test, because
the result is right and a test holds a few items. The delay appears in
production, on the account with the most data. The cause is a loop inside a loop,
and the two loops are often in two functions that each look fine alone.
[Variance Authority](README.md) records how many times a test ran each function
and each loop. Record one test at three sizes, and the counts name the two
functions while the data is still small.

## A loop inside a loop, in two functions

This code counts the replies to each comment in a thread:

```ts
export function countReplies(comments: Comment[]): number[] {
  const counts: number[] = [];
  for (const comment of comments) {
    counts.push(repliesTo(comment, comments));
  }
  return counts;
}

function repliesTo(comment: Comment, comments: Comment[]): number {
  let replies = 0;
  for (const other of comments) {
    if (other.parent === comment.id) replies += 1;
  }
  return replies;
}
```

Each function has one loop over the comments. `countReplies` calls `repliesTo`
once for each comment, and each call reads every comment, so *n* comments cost
*n* × *n* reads. Counting all the replies in one pass gives the same answer:

```ts
export function countReplies(comments: Comment[]): number[] {
  const replies = new Map<number, number>();
  for (const { parent } of comments) {
    if (parent !== undefined) replies.set(parent, (replies.get(parent) ?? 0) + 1);
  }
  return comments.map((comment) => replies.get(comment.id) ?? 0);
}
```

| Comments | A loop inside a loop | One pass |
| ---: | ---: | ---: |
| 100 | 0.016 ms | 0.002 ms |
| 1,000 | 1.3 ms | 0.02 ms |
| 10,000 | 130 ms | 0.3 ms |
| 100,000 | 12.8 s | 5.8 ms |

Median time of one call, Node 26 on an Apple M4 Max.

## Why one size does not show it

At 100 comments the slow version takes 16 microseconds, so a test of that size
passes and is not among the slow ones.

- **A time is one number.** 130 ms at 10,000 comments may be slow code or
  quadratic code. The difference matters when you fix it: for quadratic work, a
  machine a hundred times faster handles only ten times the data in the same
  time.
- **A profile is one size too.** It names the function that took the most time
  in this run. It does not show which function takes the most at ten times the
  data.
- **Classic coverage reports whether a line ran.** The inner line counts as
  covered after one round, and after ten thousand.

## Count the work at three sizes

Start with code that gets a list your users can make long: comments, rows, open
tabs, files. Write one test that builds the list, and run it at three sizes,
each twice the last:

```ts
it.each([100, 200, 400])('counts the replies in a thread of %i', (size) => {
  expect(countReplies(threadOf(size))).toHaveLength(size);
});
```

With [the recording set up for your runner](test-stories.md#record-one), here
Vitest, one variable makes the run keep its stories:

```bash
VARIANCE_AUTHORITY_STORY=1 yarn vitest run src/thread.test.ts
```

A [test story](test-stories.md) records every function call, branch and loop
round of one test, in order. Each one is a *visit*. A visit count does not
depend on the machine or on what else it was running, so small inputs are enough
to compare:

| Comments | Visits, a loop inside a loop | Visits, one pass |
| ---: | ---: | ---: |
| 100 | 20,302 | 302 |
| 200 | 80,602 | 602 |
| 400 | 321,202 | 1,202 |

The data doubles, and the visits on the left grow four times. On the right they
double. One command compares the three stories and prints the caller and the
function it calls:

```bash
variance story --file src/thread.test.ts --amplifiers
```

```text
beyond 419994  100-400 calls each run  202-802 visits each call  in 3 stories  quadratic
    src/thread.ts:6-12 countReplies
      calls src/thread.ts:14-20 repliesTo
    400 calls each run, 802 visits each call in src/thread.test.ts > counts the replies in a thread of 400
    200 calls each run, 402 visits each call in src/thread.test.ts > counts the replies in a thread of 200
    100 calls each run, 202 visits each call in src/thread.test.ts > counts the replies in a thread of 100
```

The calls grow with the thread, and so do the visits in each call. Multiplied,
they are the square. The first number, `beyond`, estimates the visits made by
every call after the first one in each run. The one-pass version gets no
`quadratic` mark. When both loops are in one function there is no call to count,
and [`variance story --growth`](test-stories.md#which-work-outgrows-its-list)
looks for them.

## The same loops in React, jsdom and Yarn

Careful code has this problem too, and one of the two loops can be yours while
the other is in a dependency:

- **React.** A comment on
  [an experimental branch of React](https://github.com/aidenybai/react/pull/1#issuecomment-7885823659)
  counts the search for the place of each row when a list is reversed and every
  row has a layout effect to run. 1,000 rows took 499,501 steps. An experiment
  that keeps the place found for the previous row took 1,000.
- **jsdom.** Reading `childNodes.length` after each `append` rebuilds the list
  of children on every read. In jsdom 31.3.0, 6,400 appended nodes take 428 ms.
  With [a proposed change](https://github.com/thearnica/jsdom/pull/1) that
  answers from the count the node already keeps, they take 3.6 ms. Both times
  are from Node 26 on an Apple M4 Max.
- **Yarn.** To find the few dependencies of one package, the package map checks
  every package in the same `node_modules`. With 16,000 packages in one folder,
  that is 256 million checks.
  [A change on a fork of Yarn](https://github.com/atlassian-forks/berry/commit/958ed39567dc8b340edae4c11ad04d350023e3d9)
  looks each dependency up by name instead.

## Four ways to remove the second loop

- **Index once.** Build a `Map` before the loop and look up inside it, as the
  one-pass `countReplies` does. The Yarn change does the same.
- **Keep the running answer.** Store the count or the total and update it when an
  item is added. The jsdom change does this.
- **Remember the last position.** When the next item is beside the previous one,
  start the search there. The React experiment does this.
- **Compute after the loop.** A total, a sort or a render that only the last
  round needs runs once, after it.

Some work is quadratic because its output is: a table that compares every item
with every other has *n* × *n* cells. Only a smaller output makes it cheaper.

## What the count does not prove

- **A mark is a place to read.** Three sizes show how the work grew across those
  sizes, for that input. If the list can never be long, the code may be fine as
  it is.
- **The size you did not change is not measured.** Reply counts grow with
  comments. Other work grows with open tabs, selected rows or installed
  packages, and you choose which one to double.
- **Work inside the engine has no visits.** `queue.shift()` is one step in the
  source, and V8 can copy the rest of the array to do it. In a
  [benchmark of Yarn](https://github.com/Variance-Authority/variance-authority/issues/2759),
  twice the packages made twice the visits and took 2.7 times as long. For
  JavaScript in Node, `variance story --growth` also reads
  [the time of each loop round](test-stories.md#time-no-visit-shows), which can
  show some of this work.

## Where next

- [Which callers multiply work](test-stories.md#which-callers-multiply-work)
  explains each line of the answer above.
- [Is the change faster?](test-stories.md#is-the-change-faster) compares the
  code before and after your fix.
- [Why does a test get slower faster than it grows?](blog/slower-than-it-grows.md)
  investigates real projects from start to end, with a test that keeps the fix.

The `variance-authority` skill shipped with the CLI gives a coding agent the
same steps, with the marks that are often false and the fixes that worked.
