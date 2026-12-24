# Quadratic complexity: your tests likely show it already

Quadratic code does four times the work when its data doubles, and a hundred
times the work when its data is ten times larger. It passes every test, because
the result is right and a test holds a few items. The delay appears in
production, on the account with the most data. Your tests can still show it:
one checks a single item, another checks four, another checks a long list, and
the work grows faster than the list does. [Variance Authority](README.md) counts
that work while the tests you have run, and two commands list the code that grew.
You set up your test runner once. There is no benchmark to write, no separate
suite and no extra code.

## A loop inside a loop

This code counts the replies to each comment in a thread:

```ts
export function countReplies(comments: Comment[]): number[] {
  return comments.map(
    (comment) => comments.filter((other) => other.parent === comment.id).length,
  );
}
```

`map` goes over every comment, and for each one `filter` goes over every comment
again, so *n* comments cost *n* × *n* checks. Counting all the replies in one
pass gives the same answer:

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
| 100 | 0.02 ms | 0.002 ms |
| 1,000 | 1.8 ms | 0.02 ms |
| 10,000 | 181 ms | 0.3 ms |
| 100,000 | 18.8 s | 5.8 ms |

Median time of one call, Node 26 on an Apple M4 Max.

## Why a passing test does not show it

At 25 comments both versions finish in under 2 microseconds, so nothing in the
run looks wrong:

- **A time is one number.** 181 ms at 10,000 comments may be slow code or
  quadratic code. The difference matters when you fix it: for quadratic work, a
  machine a hundred times faster handles only ten times the data in the same
  time.
- **A profile is one size too.** It names the function that took the most time
  in this run. It does not show which function takes the most at ten times the
  data.
- **Classic coverage reports whether a line ran.** The inner line counts as
  covered after one check, and after ten thousand.

What shows it is the same code at two sizes, and how many times each line ran at
each.

## Your tests already hold the sizes

These are the tests somebody wrote to check that `countReplies` is right. None
of them is about speed:

```ts
it('has no replies to a single comment', () => {
  expect(countReplies([{ id: 1 }])).toEqual([0]);
});

it('counts direct replies, not replies to replies', () => {
  const comments = [{ id: 1 }, { id: 2, parent: 1 }, { id: 3, parent: 1 }, { id: 4, parent: 2 }];
  expect(countReplies(comments)).toEqual([2, 1, 0, 0]);
});

it('counts a long discussion under one comment', () => {
  const replies = Array.from({ length: 24 }, (_, i) => ({ id: i + 2, parent: 1 }));
  expect(countReplies([{ id: 1 }, ...replies])[0]).toBe(24);
});
```

Each test is a different use of the code, so each brings a different amount of
data: 1, 4 and 25 comments. The check inside `filter` runs 1, 16 and 625 times.
That is the square, and it is there in tests that finish in milliseconds.

## Read it from the run

Set the recording up once: install two packages, and wrap the configuration your
runner already has in `withTestSelection`.

```bash
npm install --save-dev @variance-authority/sense @variance-authority/cli
```

| Runner | Import `withTestSelection` from | The whole configuration file |
| --- | --- | --- |
| Vitest | `@variance-authority/sense/vitest` | [Vitest](vitest.md#try-it) |
| Jest | `@variance-authority/sense/jest` | [Jest](jest.md#try-it) |
| Rstest | `@variance-authority/sense/rstest` | [Rstest](rstest.md#try-it) |
| Playwright | `@variance-authority/playwright-test`, a third package to install | [Playwright](playwright.md#try-it) |

Playwright tests drive a page, so its guide also adds the recording to the build
of your application. [Storybook and other runners](test-stories.md#record-one)
have their own steps.

Then run a few test files with one variable set, whichever runner you use:

```bash
VARIANCE_AUTHORITY_STORY=1 npx vitest run src/thread.test.ts
VARIANCE_AUTHORITY_STORY=1 npx jest src/thread.test.ts
VARIANCE_AUTHORITY_STORY=1 npx playwright test tests/thread.spec.ts
```

Each test now keeps a [story](test-stories.md): every function call, branch and
loop round it ran, in order. Each of those is a *visit*. With no suspect, start
with the code that handles what your users add to: rows, messages, files. Name
those test files and not the whole suite, because recording every call makes a
run slower.

Then ask which work grew faster than the list it was handed. The answer opens
with how to read it, and then lists the code:

```bash
npx variance story --growth
```

```text
beyond 525  25 items 625 visits,  4 items 16 visits  src/thread.ts:8  countReplies/map.arg0/filter.arg0
    `comments` of 25 items in src/thread.test.ts > counts a long discussion under one comment
    `comments` of 4 items in src/thread.test.ts > counts direct replies, not replies to replies
```

The row names the line, the argument that got longer and the two tests that
showed it. At 4 visits for each item, 25 items would make 100 visits. The code
made 625, which is 525 beyond that. The one-pass version, under the same three
tests, is not listed.

The tests can be in different files: `--growth` compares the calls of a function
whichever test made them. A visit count does not depend on the machine or on what
else it was running, so lists far too short to time can still be compared.

### When the two loops are in two functions

The inner loop is often in a function of its own, and each function looks fine
alone. Here `countReplies` calls `repliesTo` once for each comment, and
`repliesTo` goes over all of them. `--growth` lists neither, because each call
does no more than its list explains. So after `--growth`, ask a second command,
which reads how often one function calls another. Recorded again with this code,
the same three tests give:

```bash
npx variance story --amplifiers
```

```text
beyond 1278  1-25 calls each run  4-52 visits each call  in 3 stories  unproven
    src/thread.ts:6-12 countReplies
      calls src/thread.ts:14-20 repliesTo
    scale src/thread.test.ts:15 > counts a long discussion under one comment
    scale src/thread.test.ts:10 > counts direct replies, not replies to replies
    25 calls each run, 52 visits each call in src/thread.test.ts > counts a long discussion under one comment
    4 calls each run, 10 visits each call in src/thread.test.ts > counts direct replies, not replies to replies
    1 call each run, 4 visits each call in src/thread.test.ts > has no replies to a single comment
```

Read the last three lines first. With more comments, `countReplies` makes more
calls, and each call does more work: 4 calls of 10 visits, then 25 calls of 52.
That is a loop inside a loop. Each call makes two visits for each comment and two
more. `beyond` counts differently here: it adds up the visits of every call after
the first in each test, and 24 × 52 and 3 × 10 make 1,278.

The mark is `unproven` because different tests can rise together by chance. Read
the two functions named, and you usually know. To have it proven, run one of the
tests named under `scale` at three sizes, such as `it.each([100, 200, 400])` over
the number of comments, and ask again. If the calls and the visits of each call
rise at every size, as they do here, the mark becomes `quadratic`.

## Found this way: a loop in our own code

Variance Authority compares the pages and stories of a UI suite with each other,
and the function that does it had this problem. Its tests were fast, because each
one handed it a few subjects to compare. We recorded about a thousand of the
tests we already had and ran `variance story --growth`. It put that function
first: a call handed 10 subjects made 39 visits, and a call handed 12 made 111.

The three-times jump for two more subjects was enough to go and read it. On a
generated suite of 8,000 subjects it took 3,266 ms before the fix and 59 ms after.
The gain is smaller when the subjects are made almost only of shared parts: such a
suite went from 7.2 s to 1.7 s. The
[fix](https://github.com/Variance-Authority/variance-authority/pull/2693) has all
the timings, and
[a small shop](blog/slower-than-it-grows.md#a-square-in-a-shop-related-products)
shows the idea behind it on a simpler rule, step by step.

## Three ways to remove the second loop

- **Index once.** Build a `Map` before the loop and look up inside it, as the
  one-pass `countReplies` does.
- **Keep the running answer.** Store the count or the total and update it when an
  item is added.
- **Compute after the loop.** A total, a sort or a render that only the last
  round needs runs once, after it.

Some work is quadratic because its output is: a table that compares every item
with every other has *n* × *n* cells. Only a smaller output makes it cheaper.

## What the count does not prove

- **A row is a place to read.** The counts show how the work grew across the
  sizes your tests used. If the list can never be long, the code may be fine as
  it is. A small `beyond` can be chance, or a longer list whose items are also
  bigger.
- **An empty answer is not a pass.** `--growth` reads the lengths of arrays, not
  of a `Map`, a `Set` or a string. It reads a list inside an object, such as a
  component's props, only where
  [the function checks it](test-stories.md#which-work-outgrows-its-list).
- **It sees the sizes your tests use.** Code that every test hands one item, or
  lists of one length, has nothing to compare, and `--growth` counts such
  functions in its last lines. One more case in a test you have, with a longer
  list, is enough.
- **A Rust story holds no list lengths.** `--amplifiers` reads
  [Rust stories](rust-reference.md#record-a-story-of-each-test) as it reads
  others. `--growth` needs
  [one test at three sizes or more](test-stories.md#a-size-no-list-says) there.
- **Work inside the engine has no visits.** `queue.shift()` is one step in the
  source, and V8 can copy the rest of the array to do it. For JavaScript in
  Node, `--growth` can show some of this work from
  [the time of each loop round](test-stories.md#time-no-visit-shows), when one test
  runs at three sizes or more.

## Where next

- [Which work outgrows its list](test-stories.md#which-work-outgrows-its-list)
  and [which callers multiply work](test-stories.md#which-callers-multiply-work)
  explain each line of the two answers above.
- [Is the change faster?](test-stories.md#is-the-change-faster) compares the
  code before and after your fix.
- [The second loop is not in your test](blog/slower-than-it-grows.md)
  investigates real projects from start to end, with a test that keeps the fix.

The `variance-authority` skill shipped with the CLI gives a coding agent the full
procedure, with the marks that are often false and the fixes that worked.
