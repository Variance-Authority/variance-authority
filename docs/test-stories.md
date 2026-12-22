# Read what one test ran, in order

A **test story** is the order one test ran its code in, as numbered steps:
each function it ran, the branch taken at each `if`, how often each loop ran,
the values each function was handed, what it gave back or threw, and the lines
the code printed. Every
ordinary run already records which line of the test first ran each piece of
code and how long each line took, and `variance story --name`
[explains a test from that](#explain-a-test-without-recording-a-story). Record
a story when you need what happened next or how often it repeated, or to
[compare runs](#why-does-this-test-fail-on-some-runs), or tests, that passed and
failed. You can also [compare every test of a run at
once](#what-did-a-change-do-under-tests-that-still-pass), before and after a change.

## Explain a test without recording a story

With [Sense](../packages/sense) [set up for your runner](#record-one), name a
test no story was recorded for, and `variance story` explains it from the record
every ordinary run keeps:

```bash
variance story --file src/cart.test.ts --name "cart > removes the last item"
```

```text
explain  src/cart.test.ts > cart > removes the last item, from the record
  each statement once, at the line that first reached it, with the regions it was the first to run;
  for the order and the repeats, run the test with VARIANCE_AUTHORITY_STORY=1 and read its story
  ran 4 ms

  line 4    3.1 ms   78%  cart.removeItem('C3');
    @shop/cart
      Cart/removeItem  src/cart.ts:13-23, and 2 branches or loops in it
      applyTier  src/price.ts:6-9, and 1 branch or loop in it
      formatPrice  src/format.ts:14-18

  line 5     40 µs    1%  expect(cart.lines).toEqual(['5.00', '2.70']);
```

Each line of the test's body is listed in the order the test first reached it,
with its source as the checkout holds it now, how long it took in all, and its
share of the test's time. Under it are the functions that line was the first to
run, grouped by package. A function an earlier line already ran is listed
under that line only, and nothing says what ran in what order or how many
times: that is what a [story](#record-one) records. What a `beforeEach` or
another hook ran is listed apart, and when the test file changed since the
record was written, the answer says a line may have moved.

The record keeps the newest run of each test. A test the record holds but whose
lines were not timed is listed by line, and a test from a run recorded without
statement lines lists only the functions it ran. When a story is recorded for
the test, `variance story` prints the story instead.

For a Playwright test the explanation ends with the page paths the test visited,
in order, and the code that ran on each. A path is kept [as
observed](../packages/playwright-test/README.md#record-which-page-paths-a-case-visited),
without its origin, query or hash. After them come the endpoints of the
application the test asked, each with [who
answered](../packages/playwright-test/README.md#record-which-endpoints-a-case-asked):
the test's mock, the browser's cache or the server.

## What you already know, and what you do not

With [Sense](../packages/sense/README.md) set up for your runner, as
[Record one](#record-one) shows for each, every run records which code each test ran: each function, branch and loop body, as ran
or not ran. That record is the test's [journey](journeys.md), and every run
records one for every test. [`variance
covering`](test-level-coverage.md#the-process) reads the journeys and names the
tests that ran a function:

```bash
variance covering --file src/cart.ts --function removeItem
```

A journey is a set. It records that a test ran `removeItem`, `applyTier` and
`formatPrice`, and which of their branches it took. It does not record in what
order the test ran them, how many times, or what the code printed on the way.
Two questions need that:

- **What does this test do with the code I am about to change?**
- **Why does this test fail on some runs and pass on others?**

Without a story, you find the order in one of two ways:

- **Read the files.** You open each file, find the function, work out which
  function this one calls next, and remember the steps so far while you open the
  next one. When you are interrupted, you start again from the test.
- **Step through it in a debugger.** You see the values, but one line at a
  time, and only the part you step through. A test that fails one run in five
  usually passes under the debugger.

A test story is that order, recorded while the test runs and written out as
numbered steps. Each step names the file and the lines it ran, so you can read
from the top to see what the test does, or go straight to one step to see
which steps ran before it. The figure shows one test both ways: file by file,
and as its story.

The format and the name come from [Wallaby.js](https://wallabyjs.com/docs/features/test-stories/),
which shows a test story inside your editor. Here your own test runner records
it — Vitest or Rstest in Node or in browser mode, Jest, Playwright, Storybook or
a runner recorded through `/runner` — and you read it with one command, in a
terminal or in any editor.

## What does this test do with the code you are changing?

Say you want to change what `removeItem` does when the cart is already empty.
This is the method, from line 13 to line 23 of `src/cart.ts`:

```ts
  removeItem(id: string): void {
    if (this.items.length === 0) {
      throw new Error('the cart is empty');
    }
    this.items = this.items.filter((item) => item.id !== id);
    for (const item of this.items) {
      const cents = applyTier(item.cents, item.quantity);
      this.lines.push(formatPrice(cents));
    }
    this.notify();
  }
```

`variance covering` names `removes the last item` as a test that runs
`removeItem`, and from its name it looks like it checks the empty cart:

```ts
it('removes the last item', () => {
  cart.removeItem('C3');
  expect(cart.lines).toEqual(['5.00', '2.70']);
});
```

Its journey already records that the test never took the `then` on line 14, the
empty-cart branch. It does not record what the test did instead. Run the test
once with `VARIANCE_AUTHORITY_STORY=1`, and `variance story` from [the
CLI](../packages/cli/README.md) prints that, step by step:

```bash
VARIANCE_AUTHORITY_STORY=1 yarn vitest run src/cart.test.ts -t "removes the last item"
variance story --name "cart > removes the last item"
```

The first line runs the test under Vitest. [Record one](#record-one) has the same
line for Jest, Rstest, Playwright and Storybook: only the runner's own command
and its name filter differ.

In the output, `✗` is a branch the test never took, and `×2` is how many times
something ran:

```text
story  src/cart.test.ts > cart > removes the last item
  goes through 3 files in 7 steps

  1  Cart/removeItem  cart.ts:13-23
       if 14  then ✗  else ×1
  2  Cart/removeItem/filter.arg0  cart.ts:17 ×3
     steps 3-5 ran 2 times in all:
  3    Cart/removeItem  cart.ts:13-23
         if 14  then ✗
         for 18 ×2
  4    applyTier  price.ts:6-9 ×2
         if 7  then ×1  else ×1
  5    formatPrice  format.ts:14-18 ×2
  6  Cart/removeItem  cart.ts:13-23
       if 14  then ✗
  7  Cart/notify  cart.ts:25-27
```

Each step is one function the test ran, named by where it is declared:
`Cart/removeItem` is the `removeItem` method of `Cart`, and
`Cart/removeItem/filter.arg0` is the callback passed to `filter` inside it.
Under a step are the branches and loops the test ran there. Read it from the
top:

- **Step 1.** The test called `removeItem`. The condition on line 14 was
  false, so it skipped the `throw`.
- **Step 2.** The callback passed to `filter` ran three times, once for each
  item.
- **Steps 3 to 5.** The loop on line 18 ran twice. Each pass went from
  `removeItem` to `applyTier` and then to `formatPrice`, so the three steps are
  shown once, with the counts of both passes added.
- **Steps 6 and 7.** After the loop, the test continued in `removeItem` and
  ended in `notify`.

So the test that looks like it checks the empty cart removes one item from
three, reprices the two that are left and notifies. The cart is never empty,
so the `then` on line 14 is `✗` at all three steps in `removeItem`. Whatever
you write in that branch, this test passes, so you write a test for the empty
cart before you change it.

## Why does this test fail on some runs?

Say the test `saves the total it charges` fails on some runs. It calls
`checkout` in `src/checkout.ts`, which saves the order and reprices it at the
same time, then checks that it saved the total it charges:

```ts
export async function checkout(order: Order): Promise<void> {
  await Promise.all([save(order), reprice(order)]);
  console.log(`charged ${order.total}, saved ${order.saved}`);
  if (order.saved !== order.total) {
    throw new Error(`saved ${order.saved}, charged ${order.total}`);
  }
}

async function save(order: Order): Promise<void> {
  await wait();
  console.log('saving');
  order.saved = order.total;
}

async function reprice(order: Order): Promise<void> {
  await wait();
  order.total = applyTier(order.total, 2);
}
```

The two `console.log` lines were added to `checkout.ts` to see what each run
held; the test is unchanged. A story lists each line the code prints under the
step that printed it, after `»`. This is the end of the story of a run that
failed:

```text
   8  save  checkout.ts:18-22
        await 19 ×1
        » console.log saving
   9  reprice  checkout.ts:24-27
        await 25 ×1
  10  applyTier  price.ts:6-9
        if 7  then ×1  else ✗
  11  checkout  checkout.ts:10-16
        await 11 ×1
        if 13  then ×1  else ✗
        » console.log charged 450, saved 500
```

The journeys of the runs that failed differ from the runs that passed only at
the `if` on line 13. That shows what happened, not why.

**One story does not show why either.** Code after an `await` runs when its
promise settles, and two promises started together settle in either order, so an
async test can run in a different order on each run, including runs that pass.
Put two stories side by side and most of what differs is not the cause.

### Compare readings of one test

Each run of a test writes one story, and the cache keeps the stories of a
test's last 16 runs. The output calls each kept story a **reading**. Record the test until
it has both passed and failed, two or three times each, then compare:

```bash
variance story --name "saves the total it charges" --compare outcome
```

`--compare outcome` puts the readings in two groups, the runs that passed and
the runs that threw. It lists only what is true of every reading in one group
and of no reading in the other:

```text
compare  src/checkout.test.ts > saves the total it charges
  passed (4 readings) against threw (6 readings, every one threw)

  only when it passed, on every reading:
    went into  checkout  src/checkout.ts:10-16, the else of the if on 13
    said       » console.log charged 450, saved 450

  only when it threw, on every reading:
    went into  checkout  src/checkout.ts:10-16, the then of the if on 13
    said       » console.log charged 450, saved 500

  in the opposite order when it passed and when it threw, on every reading:
    applyTier  src/price.ts:6-9
      before » console.log saving when it passed, after it when it threw
```

This output shows three things, and each one names a place to open:

- **Which branch the test took.** Every run that failed took the `then` of the `if`
  on line 13, which throws, and no run that passed did.
- **What the code printed.** Every run that failed saved 500 and charged 450,
  and every run that passed saved 450.
- **In what order.** On every run that passed, `applyTier` ran before `save`
  printed `saving`, and on every run that failed, after it. That is the cause:
  `save` stores the total before `reprice` changes it.

The comparison can also print these lines:

- **A last line counts what it left out**, such as `left out, because they
  differ between readings of one side as well: 1 place, 4 lines said, 37 pairs
  in changing order`. Those differ between runs that passed too, so none of
  them is the cause. They are what you would read through if you compared two
  stories by hand.
- **`nothing separates the sides`** means the runs ran the same code,
  printed the same lines, and ran in the same order wherever every run had
  one order. The difference is in a value nothing prints, or in code that is not
  recorded, such as a dependency. Print the value you suspect with a
  `console.log` in the code under test, not in the test, and record again.
- **`cannot tell`** means nothing separates the sides in what was compared, and
  a file was left out or a story is incomplete. The difference may be there.
- **With one reading in a group**, the comparison cannot distinguish what the
  group does from what that one run happened to do, and it prints that under its
  first line. Record the test again. The runs you made earlier still count.
- **`left out of the comparison`** names each file the runs ran at a text
  whose regions the record cannot name, beside another text of it, most often
  one you edited between the runs. Nothing in that file is listed, because no
  function or branch of that text can be matched to one of the other.

What the browser said of its frames, the [paint, layout and long-frame
notes](#what-the-browser-painted-held-and-moved), is left out of every
comparison: its timings and its place change from run to run of the same code.

### Compare the runs the record kept

You do not have to record a story to start. The coverage record keeps up to 16
distinct runs of each test over the same code, and the test line each region
was charged to on each. With no story recorded for the test, `--compare
outcome` reads those:

```text
compare  src/checkout.test.ts > saves the total it charges, from the readings the record keeps
  passed (4 runs) against threw (6 runs)

  charged to a later line when it threw, on every run:
    reprice  src/checkout.ts:24-27  line 7 when it passed, line 9 when it threw

  reached only when it passed, on every run:
    checkout  src/checkout.ts:13, the else of the if

  reached only when it threw, on every run:
    checkout  src/checkout.ts:13, the then of the if
```

A region charged to a later test line on every failing run was reached later
in the test when it threw than when it passed. That is timing that goes with
the outcome, not proof the test went ahead before the code was ready.
*No line recorded* means the run kept no line for the region: it ran without
[cadence](test-level-coverage.md#which-test-statement-first-ran-a-region), or a
drain ran past its bound and left the case's later regions without a line. The
record reads regions, not lines said or the order of steps, so when it names
nothing, record the story and compare again.

### Choose the sides

The output calls each group a side. A side is the same test read again, where
only the run differs, a setup you chose and labelled, or
[another test](#why-does-one-test-pass-and-another-fail):

| `--compare` | One side | The other side | What differs |
|---|---|---|---|
| `outcome` | the readings that passed | the readings that threw | nothing you chose: the run |
| `last` | the newest reading | the reading before it | the run, and anything you edited between the two |
| `<a>,<b>` | the readings labelled `a` | the readings labelled `b` | what you set up differently for each label |

Naming more than two labels, as `--compare a,b,c`, makes each label a side.
Whatever separates them is listed under the sides that hold it, such as `only
under a and c`.

You label a run by setting `VARIANCE_AUTHORITY_STORY` to a name in place of
`1`. Use labels for a test that passes alone and fails with its file, a feature flag on and off,
or two versions of a dependency. For a test that passes alone and fails with
its file, record each setup twice under its own label, then compare the labels.
The commands below use Vitest; under another runner, use its line from
[Record one](#record-one):

```bash
VARIANCE_AUTHORITY_STORY=alone yarn vitest run src/cart.test.ts -t "removes the last item"
VARIANCE_AUTHORITY_STORY=file yarn vitest run src/cart.test.ts
variance story --name "cart > removes the last item" --compare alone,file
```

A story holds its test's hooks under either label. `before the test`, at the
top, is the code its `beforeEach` called, and what its own `afterEach` called
closes the story under the hook's line. Another test's hooks are in that
test's story, not this one.

Labels also work with no `--name`: [every test you recorded under
both](#what-did-a-change-do-under-tests-that-still-pass) is compared at once.
`outcome` and `last` compare one test.

`--compare last` is always one reading against one, so use it to see what an
edit changed, not to explain a test that fails on some runs.

## Why does one test pass and another fail?

Say the same checkout is three tests: one with a feature flag on, one with it
off, and one signed in as Mike. The test with Mike fails on every run. Each
test is a side, and the comparison sets the stories of the tests against each
other the way it sets [readings of one test](#compare-readings-of-one-test)
against each other.

Record each test twice or more, so a side is never one run. The runner's `-t`
matches part of a name, so one pattern can record all three; run it twice. As
above, the command is Vitest's, and [Record one](#record-one) has the others:

```bash
VARIANCE_AUTHORITY_STORY=1 yarn vitest run src/checkout.test.ts -t "charges"
```

Then name each test with its own `--name`, two or more:

```bash
variance story --name "charges with the flag on" --name "charges with the flag off" --name "charges as mike"
```

```text
compare  src/checkout.test.ts
  `charges with the flag on` (2 readings), `charges with the flag off` (2 readings) and `charges as mike` (2 readings, every one threw), against each other

  only in `charges as mike`, on every reading:
    went into  priceFor  src/price.ts:4-12, the then of the if on 7
```

The tests differ in their setup, and you know how. The comparison lists where
the code they ran went differently, on every reading. The code the runner ran
before each test, such as a `beforeAll` the first test in a file runs after,
depends on where the test sits in its file, so a comparison of tests leaves it
out. A
test's own code can still follow its place: a module an earlier test loaded
first, or a cache an earlier test filled, shows up as a difference that
holds on every reading.

- **A name is matched whole.** `--name "charges"` is the test named
  `charges`, not every test whose name has the word in it. Write the name as
  `variance story` lists it, with its `describe` blocks when it has any, or
  as `<file> > <name>`.
- **The tests can be in different files.** Record each file with its own run,
  then name each test; each side is named with its file. A name two test files
  have is refused until you write it as `<file> > <name>`, or narrow every name
  to one file with `--file`.
- **A test run under several Playwright projects is a test per project.**
  `variance story` lists each with its project. Name one with `--project
  <name>`, which narrows every side alike; a test that ran under two projects is
  refused as a side until you do.
- **`--label <name>` narrows every side alike**, to the readings recorded
  under that label. `--compare` compares readings of one test, so it is
  refused beside several `--name`.
- **Two tests, or one test under two labels.** When each test sets the flag
  itself, compare the tests. When one test reads the flag from outside, such as
  an environment variable, record it under [two labels](#choose-the-sides).

## What did a change do under tests that still pass?

A green run shows that no assertion failed. It does not show what the code did
differently. Record the tests of the change on both sides of it, then compare
the two labels without naming a test. Name only the test files that cover the
changed code: a recorded run of a whole suite is slow, and its stories are large.

Say a change to `src/checkout.ts` hands `charge` the currency as `'eur'`, where
it was `'EUR'`. Record the test file twice as it is, and twice with
`src/checkout.ts` served at its old text by [Janus](janus.md):

```bash
VARIANCE_AUTHORITY_STORY=head yarn vitest run src/checkout.test.ts
VARIANCE_AUTHORITY_STORY=base variance janus --since main --file src/checkout.ts -- yarn vitest run src/checkout.test.ts
variance story --compare head,base
```

```text
compare  4 cases with a reading under head and base
  2 parted, nothing separates 1, cannot tell 1

  cannot tell, because nothing separates the sides in what was compared:
    1 case left out src/checkout.ts, run at a text whose regions the record cannot name

  2 cases, none threw
    only under head: said » handed currency='eur', total=5
    only under base: said » handed currency='EUR', total=5
    variance story --file src/checkout.test.ts --name 'charges one item' --compare head,base
```

- **An entry is one difference and the tests that begin with it.** Two tests
  handed `charge` another currency, and neither threw, so no assertion reacted.
  Whether one should have is your decision. The last line opens one of the tests.
- **`nothing separates`** counts tests that ran the same code, in the same
  order, with the same recorded values. A function that returned another
  object on the same path can still be among them.
- **`cannot tell`** counts tests where no difference was found and part of the
  run was not compared, most often the changed file itself.

After you edit the code again, record it under a new label. A label keeps its
earlier runs, and what differs between runs of one label is left out.

Janus needs a runner that reads source files through Node, so Rstest has no
`base` side to record this way.

## Why the journey has no order

The journey and the story answer different questions, so a run keeps them
differently:

| You need to know | What to read |
| --- | --- |
| Which code a case ran | Its journey, the set of regions it covered |
| Which test statement first ran each region | Its [cadence](test-level-coverage.md#which-test-statement-first-ran-a-region), the statement lines recorded with those regions |
| In what order the code ran, including repeats | Its story, recorded when you ask for one |

The recorder adds calls between test and hook statements to record cadence.
It keeps one first statement per region, not every visit, and marks hook work
as a hook's.
A story step is a visit to source code, so one
test statement can produce many steps. [Coverage
composition](own-fewer-tests.md#connect-the-regions-to-test-statements) compares
tests by their region sets; a story shows the order a case ran those regions in.

- **The journey is kept for every test, on every run.** Test selection and
  `variance covering` need it for every test. Two runs that ran the same code
  in a different order have one journey, so the order async code happens to
  run in does not change which tests [test
  selection](coverage-test-selection.md#what-the-record-keeps) runs. The
  record also keeps cadence where the runner recorded statement lines.
  Asynchronous work can be attributed to a different statement on another run;
  selection does not read those lines.
- **The story is written only when you ask**, for the tests you name. Keeping
  the order adds work to every function the test runs, and a story for every
  test. Setting `VARIANCE_AUTHORITY_STORY` does not change the journeys: the
  record the run keeps is the same, byte for byte, as without the variable.

## When to record one

You understand most tests by reading them and the code they call. Record a
story when the code does not answer your question:

- **You are about to change code you do not know.** The journey names the
  code a test ran. When the call goes through an interface, a plugin, or a
  handler registered in another file, the source does not show the order it
  ran in. Ask [`variance covering`](test-level-coverage.md#the-process) which
  tests run the function, and read the stories of the first few it names.

  ```bash
  variance covering --file src/cart.ts --function removeItem
  ```

- **A test gives a result you do not expect, and nothing names the cause.** A
  failed assertion names the line in the test, not the code that made the
  value. Find the step where the story differs from the path you expected. A
  test that passes when it should not may have its branch marked `✗`, or run a
  mock and not the code it names.
- **A test fails on some runs, or fails with its file and passes alone.** Record it both ways
  and [compare the readings](#compare-readings-of-one-test).
- **One test passes and another fails**, with a flag on and off, or as two
  users. Record both and [compare the tests](#why-does-one-test-pass-and-another-fail).
- **You need to know where an object went.** A theme, a store or a config
  object is passed down through providers and wrappers, and the source shows
  every place it could come from. The story shows
  [what each function was handed](#what-each-function-was-handed) as a ref, so
  the steps handed the same ref are the path that one object took. The first
  step handed a different ref where you expected the same one is where the
  replacement arrived. The story does not show what made it; when it is a
  module's top-level binding, the module's `» holds` line names it. What a
  function returns is not shown either, so a value read with `useContext` or a
  hook appears only once the component hands it on, as a prop or an argument.
- **You hand one test to an agent to fix or extend.** The story gives it the
  steps in order, each with its file and lines, so it reads those and not the whole package.

## When not to record one

Recording adds work to every function the test runs, and writes a story
for every test in the run. For the one test you are looking into, the run takes
about as long as without it. For many tests the run is slower, and the stories are
large.

- **Not the whole suite, not a package, and not in CI.** A run records every
  test it runs, so a run given a directory, a pattern or nothing records all of
  them. Name one test file, and a test name when you have one. To [compare a
  change under passing tests](#what-did-a-change-do-under-tests-that-still-pass),
  name the test files that cover the changed code.
- **Not to find which tests run a line.** That question does not need the order.
  `variance covering` answers it from the journeys every run already keeps.
- **Not a performance test or a benchmark.** A loop that runs many thousands of
  times runs many times slower while it is recorded, and a test's story has
  counts, not times. [Measure the time](#is-the-change-faster), and use a small test to see
  [which loops do the same work again](#which-loops-do-the-same-work-again) or
  [which work outgrows its list](#which-work-outgrows-its-list). When
  one loop fills up a story you need for another reason,
  [leave its lines out](selecting.md#leave-a-hot-loop-out). The story of a request to a running
  application [does have times](vantage.md#what-each-function-was-handed-and-when-it-ran).
- **Not when a stack trace already names the line.** Open that line.

## Record one

A story comes from the same recording as the journeys, so your suite needs
that recording set up first:

- **Vitest, in Node or in browser mode.** `withTestSelection` around your
  [Vitest configuration](../packages/sense/README.md#cut-a-vitest-run-down-to-a-diff).
  Browser mode needs nothing more.
- **Jest.** The [Jest seam](../packages/sense/README.md#record-jest-journeys-without-selecting-tests).
- **Rstest, in Node or in browser mode.** The
  [Rstest seam](../packages/sense/README.md#cut-an-rstest-run-down-to-a-diff).
  Browser mode needs nothing more.
- **Playwright.** `withTestSelection` in your Playwright configuration, as
  [Playwright Test](../packages/playwright-test/README.md#record-what-each-spec-executed)
  sets it up, over an application whose build runs
  [`testSelectionProbes()`](../packages/sense/README.md#record-what-a-driven-page-executed).
- **Storybook.** The collector's
  [`tests` option](../packages/storybook-collector/README.md#skipping-stories-nothing-touched),
  over a preview built with its addon. Each story is a case, named by its title
  and name.
- **Cargo.** [`variance cargo`](rust-reference.md#record-a-story-of-each-test),
  whose stories hold each function's entry and each round of a loop, and
  nothing a test said.
- **Any other runner in Node**, such as `node:test` or Mocha, recorded through
  [`@variance-authority/sense/runner`](../packages/sense/README.md#record-a-runner-this-package-has-no-seam-for).
  A story holds what ran inside the case body handed to `case`, so run each hook
  inside it to have the hook on the story.

Then set
`VARIANCE_AUTHORITY_STORY=1` and name the tests with your runner's own
arguments, one test or one file. `variance cargo` takes Cargo's package and target
arguments rather than one test, and records a story of each test they build:

```bash
VARIANCE_AUTHORITY_STORY=1 yarn vitest run src/cart.test.ts -t "removes the last item"
VARIANCE_AUTHORITY_STORY=1 yarn jest src/cart.test.ts -t "removes the last item"
VARIANCE_AUTHORITY_STORY=1 yarn rstest run src/cart.test.ts -t "removes the last item"
VARIANCE_AUTHORITY_STORY=1 yarn playwright test tests/cart.spec.ts -g "removes the last item"
VARIANCE_AUTHORITY_STORY=1 variance run --subjects "story:cart--*"
VARIANCE_AUTHORITY_STORY=1 variance cargo --suite unit
```

Under Playwright, Storybook and the browser modes of Vitest and Rstest, the
story is of the code the page ran. Under Playwright and the browser modes, each
statement of the test opens what the page did next with its line. When the test
ran in more than one page document, such as a page and a popup or a page it
navigated, the story marks where it moves into each. Where the page went to
another document of the same origin, or reloaded, the step it happened during
says so before what the new document ran: `page navigated
http://shop.test/checkout`, or `page reloaded http://shop.test/` where the
browser reports a reload; a move back or forward is a navigation. The
address drops its query and fragment. A ref is its own document's, and what two
documents did under one statement is in the order it reached the test, not the
order it ran, so a comparison does not count that order as a difference.

- **Where stories are kept.** In [the cache](cache.md), under
  `coverage.stories/`. A story is removed 14 days after it was written, with
  [the rest of the cache](cache.md#what-is-removed-and-when).
- **Which one you read.** `variance story` shows the newest reading, and its
  header prints how many are kept. `--label <name>` shows the newest under one
  label.
- **When to record again.** A story is the code as it was when the test ran.
  After you edit that code, run the test again before you read its story.
- **As data.** `--format json` gives any story or comparison as JSON. Each
  declaration and each branch carries `at`, its place in the code:
  `src/cart.ts#Cart/removeItem/entry`, `src/cart.ts#Cart/removeItem/if#0/then`,
  `src/format.ts#module` for a file's top level. A second declaration of one
  name in a file is `handle~2`, and every branch inside it says so. `at` names
  the same code in two readings of one test, so match on it, not on line
  numbers. A file whose code the story cannot place has `at` set to the file
  alone.

## A long story opens as a summary

A test that goes through hundreds of functions does not fit on a page, and you
do not need all of it. So a long story opens as a summary, at the finest level
that fits one page: each function once, with the numbers of the steps it was
at, or each file, or each package. The header prints that, and how to open the
part you want:

```text
story  src/checkout.test.ts > checkout > pays with a saved card
  goes through 14 files in 116 steps
  drawn by declarations: by every step it would be 11712 characters, and a story is kept under 5000;
  narrow it with --in <file>, --package <name> or --around <step>, or read every step with --whole
```

Then you ask for the part you need, and that part opens at the finest level
that fits:

```bash
variance story --name "checkout > pays with a saved card" --in src/price.ts      # the steps through one file
variance story --name "checkout > pays with a saved card" --package @acme/ui  # the steps through one package
variance story --name "checkout > pays with a saved card" --around 40         # three steps either side of step 40
variance story --name "checkout > pays with a saved card" --whole             # every step, however long
```

When steps inside another workspace package, such as your design system, are
shown as one line, that line names the package, and `--package` opens it.

## What each function was handed

Every function step lists the values its parameters were bound to, after its
branches and loops, one line per time it was entered. A module lists what its
top level declared, once it has run: at its step when the test loaded it, and
in the header, as said before the test began, when it loaded with the test
file, for every test that goes through it:

```text
  3  theme.tsx  theme.tsx:1-30
       » holds Theme=ref1 react.context, ThemeProvider=ref2 function ThemeProvider
  4  ThemeProvider  theme.tsx:12-20
       » handed theme=ref5 Object, label='Save'
  7  Panel  panel.tsx:3-9
       » handed theme=ref5 Object
```

A number or a boolean is shown as it is, and a string in quotes, on one line
and cut to 40 characters. An object is shown as a ref and what it is: `ref5
Object`, `ref6 Array(3)`, `ref2 function ThemeProvider`, `ref3 react.memo`.
A React context, memo or element is named by React's own word, such as
`react.context`, when the suite's setup files include
`@variance-authority/react/story` from [React](../packages/react); without it,
each is an `Object`. A story shows what an object holds only where a guard in
the function tests it one level below a parameter, such as `o.size` or
`key[1]`: `handed o=ref1 Object, o.size=2`. It reads that value as an own data
property up the prototype chain, so no getter and no `Proxy` trap runs for it,
and it leaves the path out where a getter or a proxy holds it, and in a browser
page, where a proxy cannot be told apart. It runs no getter and no trap to say
what an object is either: a `Proxy` is a `proxy`. A string, a number or
any other primitive is written as it is, so a token a function is handed lands
in the story file beside the rest. The ref is the object's identity for the
whole run, so the same ref at two steps is the same object: here `Panel` read
the very theme `ThemeProvider` was given.

With the same setup file, in a suite that has a `document` and runs React's
development build, a function component's line also says which mounted instance
it is and which of its renders: `handed #3.2 loading=false` is instance 3, at the
second props it was given. A call with the same props is the same render. Follow
one instance by its number to see what it was handed from render to render. A
component bound to no name, as an anonymous default export is, is left unmarked.

A value a guard in the function tests that no parameter holds gets a line of
its own on the step of the function's last entry, read where the guard reads
it: a local, by its name and the line and column it is read at, `returned
parts@3:7=ref3 Array(2)`, and a call tested with no local between, `read() ??
fallback`, by the name it calls, `returned read@2:10=undefined`. A local written
again, as a loop writes it, says what it held there, not what it was first
given. Each value is said once a case, an object by its kind, so a guard in a
loop, or in a function the case calls again, says what reached it, not every
pass. A name the function does not declare itself, a global's or an outer
function's, is not noted. A call that only a bare
condition tests, `if (has(v))` or `!has(v)`, is not noted: the branch it took
says its truth. The examples elsewhere on this page leave these
lines out, so their steps read short.

A named function's own `return` and `throw` get a line too, at the step where
it gave the value: `gave total=12` when it returned a primitive, and `threw
parse=RangeError 'no *'` when it threw, an object thrown shown as its kind and
its own `message`. In a page, where reading an object could run its code, it
is shown as `object`. A returned object has no such line. Each value is written
once a test for each function, up to eight a function, and the rest are
counted as unnoted. A function passed to another is named by where it is
written: one handed to `map` inside `f` gives `gave f/map.arg0=2`. An `async`
function that returns a promise, `return p`, gives no line, and `return await
p` gives the value `p` settled to.

When you [compare readings](#compare-readings-of-one-test), a handed line is
compared as a printed one is: a value handed on every reading of one side and
on no reading of the other is listed with its step. A ref is numbered in the
order the run first met each object, so across readings it is compared without
its number: `ref Object`, by kind. A component's instance and render are left
out in the same way.

The calls that hand the values over are in the instrumented code on every run,
but they do nothing unless the run records a story: on any other run each is
one read of a variable and a branch not taken. A `return` or a `throw` is the
exception: its value passes through one call that hands it straight back. A
function's value is
shown only where its own `return` or `throw` statement gives it: not for an
arrow whose body is an expression, a bare `return`, a function that ends
without one, an anonymous function or a generator.

## What the code prints

For any other value — one inside an object that no guard tests, or one no
function was handed —
the lines the code prints are what give it, printed from the code under test,
never from the test, and three sources write them under
their step:

- **`console`.** Each line printed with `console.log`, `info`, `warn`, `error`
  or `debug`. The console still prints it.
- **[Eyes](eyes.md)**, when your tests use it. Each query with its arguments and
  what it found, each event and the element it fired on, each React commit with
  the components that rendered, and each Arrange, Act and Assert phase you mark.
- **[`vae`](../packages/event/README.md)**, when your product code uses it.
  Each announcement it makes.

A test in Node that opens its page through
[`createHarness`](../packages/playwright/README.md) also hears the page: each
`log`, `info`, `warn`, `error` or `debug` line it printed as `page console.<level> <text>`, a page error as `page error
<first line>`, a crash as `page crashed`, and each document its top frame
loaded as `page navigated <address>`, or `page reloaded <address>` where the
browser reports a reload; the address drops its query. Each lands on the step
that was running when Node heard it.

So when you need a value the story does not hold, add a `console.log` that
prints it, record the test again, and read the line at its step. A step shows
its first 5 lines and counts the rest.

The line goes in the code under test, not in the test. The test checks what it
checked before; the log only makes this run say what it held, which is what
site reliability engineering calls white-box monitoring: the system reports
its internal state, where black-box monitoring sees only what a user would. To
find the value behind a test that fails on some runs, print it, record runs
that pass and runs that throw, and [compare them](#compare-readings-of-one-test):
a line every run on one side printed, and no run on the other, is listed with
the step that printed it.
Take the `console.log` out before you change the code.

## What each line did to the page

When the test has a document, as under jsdom, in the browser modes of Vitest
and Rstest, or in the page a Playwright spec drives, each line of the test that
changed the page says how much it changed:

```text
page +1 −0 nodes, 2 attributes, 0 text
```

Nodes added and removed, attributes set, and text nodes changed since the
line opened, what arrived while it awaited included. A subtree added at once
counts as one node, and `textContent` set on an element replaces its nodes
rather than changing text. A line that changed nothing says nothing. A
`findBy` or `waitFor` that passed on such a line waited on no change to the
markup: what it looked for was there, unless it waited on a
property the markup does not carry, such as an input's `value` set by a timer.
Hooks are no test line: a hook's line, and the end of the test, close the
watch until the next test line opens, so what hooks and a testing library's
cleanup change has no note. In a browser page one still can: a cleanup imported
from a package, in a test file that writes no hook of its own, runs before the
test ends and lands its change on the test's last line. Under Playwright, a
hook declared in a helper file closes the watch as the spec's own hooks do,
but a fixture's code after `use` runs no statement, so what it changes lands on
the test's last line unless one of the spec's `afterEach` hooks ran before it.
A document a statement loads is counted from the statement after it. Changes
inside a shadow root are not counted.

Each change behind the count is kept too, as one line of plain text in the
story file:

```text
dom + div role="dialog" "Confirm order" in Dialog at commit 2
dom − li id="c3" "Item C3"
dom @aria-busy p "idle" absent→"true"
dom text p "idle"→"done"
```

`+` is a node added and `−` one removed, `@name` an attribute with its old and
new value, and `text` a text node's old and new text under its parent. A node
is written as the page states it: its tag, its `id`, `type` and `role`
attributes, and its `aria-label` or the first 80 characters of its text. A role
the tag implies is not written, so `--page 'role="dialog"'` finds a
`div role="dialog"` and `--page '+ dialog'` finds a `<dialog>`. An added
subtree is one line for its root and one for each node inside it that has a
`role`, an `id`, an `aria-label` or a text of its own, so a search finds a
button inside a dialog. A node moved is written as removed and added again.
With `@variance-authority/react/story` in the setup files, a change names the
component that rendered the node, `in Dialog`, and the React commit it was
written under, `at commit 2`. A direct `append` between two commits is written
under the next one; only what is left when the line ends has no commit. What a
field holds is never written: an `input`'s `value`, typed or set, is named and
not shown; a `textarea`, a `select` and an editable region (`contenteditable`)
are left out with everything inside them, from every line, their own and their
parent's; and a chosen `option` shows only as its `selected` attribute.

`variance story` prints only the count. Ask for the changes by what they hold,
and the answer is one row per change that matches, whatever the size of the
page:

```bash
variance story --name "opens the dialog" --page 'role="dialog"'
```

```text
  2 of 3 changes to the page hold `role="dialog"`; open a step with --around <step>
  appeared     step 2  line 11  commit 2  + div role="dialog" "Confirm" in Dialog
  disappeared  step 3  line 12            − div role="dialog" "Confirm"
```

A row says whether the node appeared, disappeared or changed, the step, the
test line or `hook line` it stood on, and the commit. The pattern is matched as
plain text in whole words: where it begins or ends with a letter or a digit, the
line must not go on with one, so `Item C3` finds that row and not `Item C30`.
The story file is plain text, so `rg -w` over it finds the same lines. A
pattern nothing matched says so, with how many changes it searched, and, when
the page outgrew the story's share, that the later lines were not kept and the
node may be among them. Past 50 rows the answer says how many more there are,
to narrow the pattern. Under `--compare`, a change
that lands at another commit on every failing run is set apart like any other
line the code said. A test run without a document has no `page` note and no
changes.

## Which loops do the same work again

A loop's count says how often it went round, and not whether the rounds did the
same work. A loop over a thousand different items is often fine, while one that
reads a whole file again for each of three items is often not. Once the test has
[a story](#record-one), ask it for what the rounds had in common:

```bash
variance story --name "prices three items" --repeats
```

```text
  2 loops and callbacks made some of the same visits in every round, the most made again first;
  the same visits are not the same input, so read one before you change it
  a round runs until the next begins, so it can hold work of a generator's or a stored callback's caller, or of another call of the same function
  again 6000  3 rounds, 3000 visits the same in each, of 3002-3032  src/cart.ts:40-46  Cart/priceAll, for
  again    8  5 rounds,    2 visits the same in each, of 2          src/cart.ts:48     Cart/priceAll/map.arg0
```

A visit is one entry into a function, a branch or the body of a loop. In the
first row, each of three rounds made the same 3000 visits, so 6000 visits came
after the first round had already made them. `of` is the fewest and the most
visits a round made. A story does not hold where the last round ended, so `of`
leaves that round out, and the last round is compared with the others up to the
next code of the same function outside the loop. When the function ran more than
once, the row is the run that repeated most. A loop whose rounds share nothing
but the loop itself is not listed, and past 20 rows the answer counts the rest.

A function written in a call, such as `map((item) => …)`, is read like the body
of a loop. One handed over by its name, as in `map(price)`, is not listed.
Neither is a loop written in the test file itself.

A round is everything that ran until the next one began, so a row can hold work
that is not the loop's own:

- The loop of a generator gives control back to its caller in every round, and
  the caller's work is counted with it.
- A callback that is stored and called later, such as an event listener, is
  counted with whatever ran between two calls of it.
- A function that calls itself, or whose async calls overlap, can have rounds of
  two calls read as one, because a story does not hold where a call ended.

A row is a place to read, not a defect. A loop that does one thing for each of
ten items is listed as well, and that can be the work that was asked for. The row
cannot say how long the work took, or whether the rounds were given the same
input: a visit that opens a file counts as much as one that adds two numbers.
Work inside a library that is not instrumented makes no visits. Before you say a
change is faster, [measure it](#is-the-change-faster).

To see what a round ran, read the steps through the loop's file with
`--in src/cart.ts`. Work done twice outside a loop, such as two callers that
compute the same thing, is not listed, so an empty answer does not say that
nothing was done twice. When the header says the recording filled up, the rows
cover only the part before that: give the test fewer items.

## Which work outgrows its list

Code that is slow on real data is often fast in its tests, because the tests hand
it three items. What shows earlier is how its work changes with its input, and
[ordinary tests often hold enough sizes](quadratic-complexity.md) to see it. Give
the code a short list in one test and a longer one in another,
[record both](#record-one), and ask for what grew:

```bash
variance story --file src/cart.test.ts --growth
```

```text
growth  read from 2 stories
  1 of 1 function handed lists of different lengths visited some code more times than the longer list explains, the furthest beyond it first;
  a longer list is not the only thing that differs between two calls, so read one before you change it
  a return matched to a function entry keeps that call on the stack until it returns. Where the story cannot match a return, it infers when the call ended from later visits. An inferred call may be charged to a caller below it, which a row names as through that function or directly. A function nothing instrumented called is called by the runner; a call a function makes of itself counts in the outer call, and of the lists a call is handed, only the longest array is read
  beyond 72  12 items 144 visits,  6 items 36 visits  src/cart.ts:12-16  clashes
      `offers` of 12 items in src/cart.test.ts > checks twelve offers
      `offers` of 6 items in src/cart.test.ts > checks six offers
```

Handed 6 items, one call of `clashes` ran the code on lines 12 to 16
36 times, which is 6 for each item. At the same 6 for each, 12 items would make 72
visits. The call made 144, so 72 are beyond the list. A loop inside a loop looks
like this, and so can other work, so read the lines before you decide. Code that
visits each item once, in lists of any length, is not listed, and neither is the
function a sort compares with. A function has one row, for the part of it that
went furthest beyond. Handed several lists, a call is read by the longest, and
the row names it.

`--growth` reads many tests at once: the newest story of every test that
`--file`, `--name`, `--project` and `--label` match, or of every test that has
one. The two lengths may come from different test files, or from two calls in one
test.

A row is a place to read, not a defect:

- **Two calls can differ in more than length.** A list of twelve records that
  each hold fifty rows makes more visits than three records of one row each,
  and the work can still be one visit for each row.
- **A small `beyond` can be chance.** Work for one or two items often leaves
  early. Hand the function a list several times longer and see whether the row
  grows.
- **A call that calls itself holds the inner calls' work.** The outer call is
  handed the longest list and counts every visit of the function inside it, so a
  recursion is listed by its whole work. When the reader cannot match a return
  and never sees the outer call continue, it may read the two calls in sequence,
  each under its own list.
- **A listener written in the call counts for it only while the call runs.** An
  arrow that `listen(items, () => refresh())` registered and that fires after the
  call returned is no part of that call. A listener with a name of its own is its
  own function.
- **It has counts, not times.** [Measure the time](#is-the-change-faster) at a size
  you expect in real use, before and after a change.

An empty answer does not say that nothing grows. Only the lengths of arrays are
read, not those of a `Map`, a `Set` or a string, and a list inside an object is
read only where a guard of the function checks it. Work in a function that was
called is that function's own row, under the list it was handed itself; work in a
callback with no name, while the call it is written in runs, is that call's.

The last lines of the answer count what was not read:

- functions handed lists of one length only, empty lists aside;
- files changed between two stories: only calls at the newest text are compared,
  so record the older tests again;
- files the recording holds no functions for, such as a built `dist/`;
- calls handed more than a note holds, 240 characters: a longer list may be past
  the cut;
- [stories that lost some of what their tests ran or said](#when-the-detectors-report-incomplete-stories).

### When the detectors report incomplete stories

The story header reports gaps in the ordered recording. Synchronous JavaScript
tests in Node also keep region visit counts, direct array measurements, and
work per caller and callee. Those measurements can still supply size
comparisons after the ordered recording fills. Work charged to a callback
needs the ordered recording. The `growing` amplifier mark can also use calls
kept in order by the detector, up to 256 calls in one caller activation.

When `--growth` says a story “lost some of what its test ran or said”,
comparisons can still use the calls and lists it read. A size estimated from
region visits needs counts for the whole case. When `--amplifiers` says a story
“lost some of what its test ran, or another test ran in the middle of it”, that
story supplies no evidence for a mark. Other sizes in the same family can
still supply evidence.

If a detector needs evidence that exceeded the recording limit, rerun with
fewer items. If one function was handed arrays at many lengths within one
test, record each input size as its own test. If the tests interleaved, record
the affected test on its own. If the detector reports unresolved files,
record against the source you want to compare.

### A size no list says

A test can build its input itself, from a number, and hand the code no list at
all. `--growth` then reads the size from the stories. The tests that start on one
line of one file, such as those a loop or `it.each` writes, are one family, and
the stories of three or more of them are compared region by region. The loops
that walk the input once are most of a program's work, and their visits grow
together: that shared growth is the size. A region whose visits rise at 1.5
powers of it or faster is listed:

```text
  of 1 test family sized by the loops that walk their input, 3 regions rose at 1.5 powers of the size or faster, the steepest first;
  a size read from the tape is the input up to a constant, so read the region before you change it
  slope 2.00  src/pairs.js:7  pairs  for#1/body/for#0/body/if#0/then
      28 visits at size 1 in pairs 14, 252 at 3 in pairs 42, 2,268 at 9 in pairs 126
  slope 2.00  src/pairs.js:6  pairs  for#1/body/for#0/body
      196 visits at size 1 in pairs 14, 1,764 at 3 in pairs 42, 15,876 at 9 in pairs 126
  slope 2.00  src/pairs.js:7  pairs  for#1/body/for#0/body/if#0/else
      168 visits at size 1 in pairs 14, 1,512 at 3 in pairs 42, 13,608 at 9 in pairs 126
```

The size is the smallest run's multiple, not a count of items: the tests here
built 14, 42 and 126 items, and the loop inside the loop ran their square. A
region inside a loop that grows is multiplied by that loop's rounds, so the size
is read from the regions no growing region is around.

A family has no size, and the last line counts it, when it ran fewer than three
stories, when its sizes are fewer than three apart or span less than four times,
when its stories could not place the same files, or when two growths are shared
by as many regions and neither is a power of the other: then two inputs moved
apart, and either could be the size. Where two growths are shared alike and one
is a power of the other, the slower is the size.

### Time no visit shows

Work where no probe is adds time and no visit: a builtin such as a spread that
copies every key the rounds before it added, or code the recording left out. A
reducer that spreads its accumulator makes one call a round, so its visits grow
with the size while its time grows with the square. A test's story reads the
clock every 256 visits it keeps and where each test starts and ends, and
`--growth` reads each round of a family's stories against that clock: a round
whose time rises at half a power of the rounds or faster, while its visits a
round stay flat, is listed beside the regions that outgrew the size. Record
such a run with `VARIANCE_AUTHORITY_STORY_PAGE=off` beside
`VARIANCE_AUTHORITY_STORY=1`: the page watch reads the document a test changes,
and in a DOM that runs in Node, such as jsdom 26, those reads can slow the
test's own inserts and show as time the code never spent. Off, the story keeps
no `dom` or `page` lines.

```text
  1 round took longer the more rounds ran while its visits stayed flat, the steepest first;
  the cost is where no probe is, a builtin or code the recording left out, between one round's start and the next
  slope 0.81  cases/superlinear-case/fixture/ours/spread-reducer.js:5  byKey/reduce.arg0  entry
      0.068 ms a round at 800 rounds in n 800, 0.097 ms a round at 1,600 rounds in n 1600, 0.21 ms a round at 3,200 rounds in n 3200
```

The rounds are the axis, so a family needs no size for this: its rounds must
reach three counts or more, the most at least four times the fewest. The most
rounds must take 2 ms or more in every story, since a loop of microseconds is
read in the clock's noise; where a test ran more than once at one count, the
slowest run at the fewest rounds must stay under the fastest at the most. A
round's time is read between the first and the last tick the loop holds, since
a tick before it or after it may hold work the loop did not do: a loop of fewer
than about 512 visits holds too few ticks and is not read. Between them, the
loop is cut into stretches of at least a round and 256 visits, and a round's
time is the median time a visit takes over the stretches, times its visits, so
a stall in one stretch, such as a loaded machine's, raises neither a round's
time nor, through it, the 2 ms the most rounds must take. A round's time runs
from its start to the next round's start, so the cost may be
under the round or after it in the loop that calls it: where listed rounds ran
as many times as each other in every story, they are one loop seen from each
region it visits once a round, and only the region the loop enters first is
listed. The story that ran a family's code first in its process ran it before
the engine compiled it, and its rounds hold that cost; with sizes run smallest
first it would slow the fewest rounds and hide a rise, so it is left out of the
time reading, and a family must still reach three counts without it. A Rust
story keeps no clock, and a story a browser page hands over keeps none yet, so
this reads JavaScript stories that ran in Node only. A case whose route filled
can still supply region counts, while hidden timing needs the whole route for
each size it reads.

A cost a fixed per-round cost swamps is not read. A scan that reads a file in
8 KiB chunks up to a 1 MiB cap and re-splits its text on each read is quadratic
in its reads, but the cap keeps its sizes within eight times, and the fixed
cost of a read holds a round's time flat until about 64 reads: its time in all
rises with a slope near 1.4, under the square this reading needs.

## Which callers multiply work

`--growth` reads the lists a function was handed. Work also grows where nothing
hands a list: a caller calls a function once for each item, and that function
goes over every item it was given so far. Each call stays small, and the calls
together are a loop inside a loop, which is
[quadratic work](quadratic-complexity.md). Ask which callers call one function many
times each time they run, over one test whose loop makes the call eight times or
more, or one test recorded at three sizes or more, such as an `it.each` over
them:

```bash
variance story --file src/cart.test.ts --amplifiers
```

```text
amplifiers  read from 3 stories
  1 caller called a function more than once in one run, marked rows first, then the most visits beyond one call;
  quadratic, 1 of those shown: across three sizes or more of one test, each size makes more calls each time the caller runs and more visits each call
  growing, 1 of those shown: within one run of the caller, over eight calls or more, each call makes more visits the later it comes
  a return matched to a function entry keeps that call on the stack until it returns. Where the story cannot match a return, it infers when the call ended from later visits. An inferred call may be charged to a caller below it, which a row names as through that function or directly. A function nothing instrumented called is called by the runner
  beyond 308  4-16 calls each run  4-16 visits each call  in 3 stories  quadratic  growing in 2 stories
      src/cart.ts:4-8 Cart/addAll
        calls src/cart.ts:10-15 Cart/add
      growing in src/cart.test.ts > adds 16 items
      growing in src/cart.test.ts > adds 8 items
      16 calls each run, 16 visits each call in src/cart.test.ts > adds 16 items
      8 calls each run, 8 visits each call in src/cart.test.ts > adds 8 items
      4 calls each run, 4 visits each call in src/cart.test.ts > adds 4 items
```

The test `adds %i items` runs at 4, 8 and 16 items. Each time `addAll` ran it called `add` once for
each item, and each call of `add` went over the items added before it, about two
visits an item, so the mean call made about as many visits as the test has
items. The recorded return of `addAll` keeps the final call with the others.
`calls each run` and `visits each call` come from one run of the caller in each
story. The reader takes the run that made the most visits among those that
called more than once. If they all called once, it takes the one that made
the most visits. A row is one caller and
one function it calls. `beyond` estimates the visits made by calls past the
first each time the caller ran: in each story, the calls past one in each run
that called the function, times the mean visits each call made, summed over the
stories:
3 × 4 + 7 × 8 + 15 × 16 = 308. It orders the rows after the marked ones. A
mark claims that the visits grow faster than the calls, and each mark reads
that on the size it can control:

- `quadratic` compares the sizes of one test: a test is its first line that
  ran, so the cases of one `it.each` are one test, and two tests are two
  however alike. Each story of the test is one point, the calls and visits
  from the run the row uses for that story's figures.
  The test needs three
  call counts or more, the most at least four times the fewest, a call's
  median cost that ranks with the count of calls, and visits that rise against
  calls with a log-log slope of 1.5 or more. Cases of one `it.each` that hand
  in different inputs, rather than one input at several sizes, jump between
  costs instead of climbing, and fail the rank. Here 4, 8 and 16 calls make
  16, 64 and 256 visits a run, a slope of 2.
- `growing` reads one run of the caller: eight calls or more along the row,
  taken in the order they were made, cost more the later they come. Their costs
  rank with their order, the last quarter costs at least twice the first, and
  they climb as a ramp, not as one step: a straight line through them leaves
  less unexplained than the best split into a cheap part and a dear part. A
  step is a branch that starts running, or a buffer that starts flushing, not
  state that builds up. The tests named under `growing in` are where it did,
  here `adds 8 items` and `adds 16 items` both put eight calls or more on the
  row.

The last lines name the tests where the row did the most work: open those
first.

A benchmark often keeps the loop in its own body: it builds a store of n items
and updates it n times. The test then calls your function itself, and the row
can be `driven by the runner`:

```text
  beyond 64796  16-128 calls each run  49-385 visits each call  in 4 stories  driven by the runner
      the runner
        calls src/store.js:6 createStore/update
      128 calls each run, 385 visits each call in src/store.test.js > updates 128 rows
```

It passes the same comparison as `quadratic`: more calls at each size of one
test, and more visits each call. But no instrumented function was seen
making the calls, so the test's loop did, or a library the run did not
instrument, such as a framework that calls your row component once for each row.
Where the row reads `the runner, through X or directly`, X may have made them:
look there first. Then read what the calls share:

- **One input**, as here: the work is quadratic wherever the application makes as
  many calls.
- **A new input for each call**: no call pays for the others. How one call grows
  with its own input is a separate question.

A row can also be `unproven`, which is a state, not a mark. Across different
tests its calls each run and its visits each call rise together, and no one
test runs it at three sizes, so nothing yet tells one input driving both from
tests that each brought their own:

```text
  beyond 1121.5  1-2 calls each run  30-118.5 visits each call  in 21 stories  unproven
      src/checkout/total.ts:12-30 totalOf
        calls src/checkout/total.ts:32-41 linesOf
      scale src/checkout/total.test.ts:44 > totals a cart split in two
      scale src/checkout/total.test.ts:18 > totals a cart
```

A row is unproven where three stories or more hold it, the most calls each run
at least twice the fewest, a call's median cost ranks with the count of calls,
and the visits rise with a slope of 1.5 or more. The `scale` lines name the
tests, one or two of different tests, whose stories made the most calls along
the row, with the first line of each that ran. Run one of them at three sizes
or more, such as `it.each([n, 2 * n, 4 * n])` over the input that drives the
calls, record that test alone and ask again: the row is then `quadratic`, or it
is not. Unproven rows come after the marked ones. A row that is marked, or that
one test already runs at three sizes, is never unproven: that test has
answered.

`--amplifiers` reads the newest story of every test the flags match, as
`--growth` does, and prints the first 20 rows. Like `--growth`, it gives a
place to read, not a defect:

- **A mark needs enough points.** Two sizes always rise together, so a row
  seen at fewer than three sizes of one test is never `quadratic` or `driven by
  the runner`, and a row with fewer than eight calls in one run of its caller is
  never `growing` there. [Incomplete stories](#when-the-detectors-report-incomplete-stories)
  and stories with unresolved source supply no evidence for marks.
- **Calls that run at once prove nothing.** Code after an `await` runs when the
  promise settles, amid whatever else started meanwhile, and the story cannot
  say which call it belongs to. A run of the caller in which a call took work
  that an await returned into, while another call was still waiting, is left
  out of the marks, as calls under `Promise.all` or a pool such as `pLimit(4)`
  are. Calls awaited one after another, `for (…) await f(item)`, keep their
  cost.
- **`growing` is not always a square.** It also marks calls that are handed
  larger inputs the later they come, such as a caller run over larger tables
  one after another: each call grows, and the work is linear in what each was
  handed. Read what the calls were handed before you call it quadratic.
- **Different tests are not sizes.** Each test brings its own input, so more
  calls in one and dearer calls in another can rise together by chance;
  `quadratic` reads the sizes of one test alone, and across tests a row is only
  `unproven`. Record the code under one test at three sizes or more to have it
  compared; `growing` reads one run, so it holds where `quadratic` has no sizes
  to compare.
- **A caller nothing instrumented is the runner.** A test file the run did not
  instrument calls the code it tests, so its calls are counted under the
  runner, and its loop shows as calls of the runner. So are calls made
  by a library the run did not instrument. A row of the runner is never
  `quadratic` or `unproven`. It is `driven by the runner` where the sizes of one
  test show both rising. It can be `growing`: a call costing more for the calls
  before it is work the code under test carried.
- **Some returns are not recorded.** A call that threw, or of an unnamed, async
  or generator function, or of a `return` with a `finally` block or iterator
  cleanup still to run, counts as returned
  once another function runs and the story comes back neither to it nor, before
  its caller goes on, to a callback written in it, so a call made after it may be
  counted for it or for a caller below. The row then names that function,
  `through` it `or directly`: open both. A throw caught inside a recursion can
  also move the row one caller up.
- **It has counts, not times.** [Measure the time](#is-the-change-faster) before
  you change a row.

## Is the change faster?

A story says where work is repeated or grows. It cannot say that a change saved
any time, and a single timing cannot either, because the same code takes a
different time on every run. Write a small script that hands the function a large
input, does the work a dozen times and prints the fastest. Run it in a fresh process on three builds in
turn: the code before the change, the code after it, and the code before it once
more as a control. Repeat that at least five times, and compare the fastest run of
each build.

For a function that compared every subject with every other, which `--growth` had
listed, 2,000 subjects took 140 ms before the fix, 10.8 ms after it and 134 ms in
the control. The control is what makes the figures readable: the same code moved by
up to 5%, so a gain of 5% would have been no gain.

Three more things decide whether the figure is true:

- **The tests that cover the code still pass.** `variance covering` names them.
- **The output is the same**, byte for byte, for the same input.
- **The input reaches the code the row names.** Our first one had subjects that share
  nothing, and both builds took the same time.

Keep the gain with a test that asserts a count, such as how often a file was
opened. A test that asserts a time fails on a busy machine. Then record the same
tests again and ask for the list once more: the row should be gone, or smaller.
The `variance-authority` skill, which ships with [the CLI](../packages/cli/README.md),
gives a coding agent the whole sequence, profiling included.

## What each line sent

Under Playwright, a line of the spec on which the page sent a request, got an
answer back, or still waited on one, says so at its end:

```text
sent POST /api/order, GET /api/price
POST /api/order 201
still out GET /api/price
```

What the line sent, in the order the page sent it; each answer that came back
while the line ran, with its status, or `failed` for one that never answered;
then what the page had asked for and not yet got when the line ended. So a line
that asserted while a response was still out names it, and when two runs heard
the same two answers in opposite orders, [comparing
them](#compare-readings-of-one-test) lists that order.

A request is its method and path, never its query or its body: those carry the
application's data, often a token, and the story is a file anyone who reads the
run can open. The path is written as it is, so a token carried in a path is
written too. Fonts, images, media and open channels such as a WebSocket are
left out, since every page has them and no line waits on them. A request is told
on the line during which the runner heard it, which is the line that sent it or
a later one, never an earlier one. A redirect is two requests, the first
answered with its `3xx`.

The runner hears the requests from Playwright, so nothing in the page is
replaced to see them. In the browser modes of Vitest and Rstest, Storybook and a
test with no page, no line names its requests.

## When a Suspense boundary falls back and unlocks

With `@variance-authority/react/story` from [React](../packages/react) in the
suite's setup files, the story tells each time a React `Suspense` boundary
shows its fallback and each time it unlocks, at the moment it happens. Each
note lands among the other notes of the line that was running, so the story
reads in the order things happened:

```text
test line 13
suspense CheckoutPage › Suspense shows its fallback
console.log cart arrived
suspense CheckoutPage › Suspense unlocks
test line 15
```

A boundary has no name of its own, so it is named by the component that wrote
it — in a production build, which keeps no writer, the one it sits inside.
Each boundary gets its own notes, and one that falls back again is told again.
A boundary that never showed its fallback gets no note. Neither does one taken
off the page while it was showing it. A boundary out of sight, under a hidden
`Activity`, is told when it comes into sight. The boundaries are read at each commit
React makes, so a boundary whose fallback is empty is told too, and one that
falls back and unlocks within one commit is not seen. React announces its
commits only to a listener there before it loaded, which a setup file is.

A test that times out waiting on data saw its boundary fall back and never
unlock. When you [compare its readings](#compare-readings-of-one-test) with
`--compare outcome` against a reading that passed, the boundary's `unlocks`
note is listed under `only when it passed`. The notes read a document the setup
file loaded into, as under jsdom and the browser modes of Vitest and Rstest:
the page a Playwright spec or a Storybook story drives has none.

## What the browser painted, held and moved

In a page Chromium runs, under Playwright, Storybook or the browser modes of
Vitest and Rstest, the story also says what the browser reported of its
frames, after the step it followed:

```text
test line opens
  first paint
  largest paint: h1.title
test line holds
  handed item='cake'
  console.log chose cake
  held a frame (121 ms)
test line pushes
  page +1 −0 nodes, 0 attributes, 0 text
  layout moved 0.25
```

- **`first paint`** is when the browser first drew the page.
- **`largest paint: <element>`** is each time a larger element finished
  drawing, named by its tag and its id or first class. It says `largest paint`
  alone when the element is gone.
- **`held a frame (N ms)`** is a frame that took more than 50 ms, placed after
  the script that held it longest: a handler that blocked the page.
- **`layout moved <score>`** is a move of content already on the page, scored
  as the browser scores layout shift. A move right after a click or a key is
  told too.

The browser reports each of these after the frame ends, so each is placed by
the time the browser gives, after the step that was running then. Only a
report the browser delivers after that line's story was already read, at the
next statement, is told on the next line instead.
A browser that reports none of these types tells none of them, and one that
reports some names the rest once, as `unseen here: long-animation-frame`.

These notes are for reading. Their durations, scores and the line they land on
change between runs of the same code, so `--compare` leaves them out.

## What a story does not show

- **What an object holds, and values never handed to a function.** A ref says
  which object, not what is in it. Print what you need from it and record
  again, or set a breakpoint at the line the story names.
- **Other processes.** A story covers the test's own process, or under
  Playwright, Storybook and the browser modes of Vitest and Rstest, the page. Code the test calls in another
  process, such as a server, is not on it; under Playwright, each line names
  [the requests it sent](#what-each-line-sent) there.
- **Some pages.** Under Playwright, a page closed or replaced before its
  statement ended loses what it ran since the statement before. The header says
  so.
- **The order inside one step, or how each pass of a loop differed.** A step
  lists its branches in the order the code has them, and a loop is shown once,
  with the counts of all its passes added together. Use a debugger for that;
  [`--repeats`](#which-loops-do-the-same-work-again) says only what the passes
  had in common.
- **Calls and returns.** A story is not a call stack. The step before another is
  the code that ran just before it, not always its caller, and code after an `await`
  appears where it ran, not under the call that started it.

The header prints when a story is incomplete, and why:

- The recording filled up before the test ended.
- The test printed more than the 4,096 lines a story keeps.
- The test threw, and the story ends where it stopped.
- Another test's work ran in the middle of this one, and was left out.
- A file is shown by name alone, because it changed since the test ran. Run
  the test again.
