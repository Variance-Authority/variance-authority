# The second loop is not in your test

A test fills a table with 80 rows and checks it, and it takes a moment. Then somebody makes the table ten times bigger, and the test takes not ten times as long but about a hundred. You read the test again, looking for the loop inside the loop, and there isn't one. It adds a row, looks at the table and adds the next row, and every line looks innocent.

The second loop is there, only it is inside a library that the test calls. (Which one hides behind "looks at the table" you'll see near the end, because it's the hardest of them to catch.) One call of it costs almost nothing. Only all the calls together are slow, and they get slower with every row you add.

We'll look for it in two libraries that you may well have in your own project, [react-focus-lock](https://github.com/theKashey/react-focus-lock) and [Testing Library](https://github.com/testing-library/dom-testing-library), and then in a few lines of an online shop. A third library, [Immer](https://github.com/immerjs/immer), comes at the end as a warning. Each of the four was slow in its own way, and only focus-lock and the shop were slow because of a loop inside a loop. So it helps to know how to tell one kind of slow from another, before you begin to repair anything.

## Twenty people and one front door

Here is real code, from [focus-lock](https://github.com/theKashey/focus-lock) as it was in May 2021. It is the engine of [react-focus-lock](https://github.com/theKashey/react-focus-lock), which keeps the keyboard inside a dialog, and before it moves the focus, it collects every element you could tab to and drops the hidden ones:

```ts
const isVisible = (node) =>
  !node ||
  node === document ||
  (!isElementHidden(window.getComputedStyle(node, null)) &&
    isVisible(node.parentNode));

const filterFocusable = (nodes) =>
  toArray(nodes).filter((node) => isVisible(node));
```

We left out the lines for shadow roots, and the rest is as it was. There is one `filter`, and one call for each element, so where is the second loop? It is in `isVisible(node.parentNode)`. An element is visible only if its parent is visible too, so every call climbs up to the top of the page and asks `getComputedStyle` at every step. Twenty buttons in one form climb through the same form, the same dialog and the same page, twenty times.

<!-- figure: climb -->

Think of twenty people in one office who each want to know whether the building is open, and each of them walks down to the front door to look. Every walk is short, and nobody does anything wrong. But the door is checked twenty times, and in a bigger building with more floors, more people walk further.

That last part is where the growth comes from. If you only add buttons to the same form, each brings one more climb of the same length, and the cost goes up in a straight line. But a page that gets bigger usually gets deeper too, and then there are more climbs and each of them is longer. Twice the elements at twice the depth is four times the calls.

There is nothing wrong with `isVisible` either. It is an ordinary recursive function, the kind everybody writes, because it says exactly what the rule says: visible means "my parent is visible, and so am I". Its neighbours do the same. Testing Library's `getAllByRole` checks every element it finds for whether it is hidden, by [climbing through all its parents](https://github.com/testing-library/dom-testing-library/blob/main/src/role-helpers.js), and jsdom works out an inherited colour by [walking up the ancestors](https://github.com/jsdom/jsdom/blob/main/lib/jsdom/living/css/helpers/computed-style.js) until one has it. Each of these is right, and each is short on its own. The cost appears only when somebody calls it once for every element, from a loop that can't see what is inside.

In a browser, `getComputedStyle` is fast, and nobody noticed. In jsdom, the browser imitation that most JavaScript test runners use when a test needs a page, it was about 5 ms a call, as [the report](https://github.com/theKashey/react-focus-lock/issues/151) measured it, and a dialog with three buttons took 200 ms to render. Half a year before, another team had [found](https://github.com/theKashey/react-focus-lock/issues/125) that removing the component cut the time of their 83 tests from 110 to 50 seconds.

And one call wasn't a fixed price either. A bigger page usually has more styles, and until this year jsdom checked an element against every CSS rule on the page. In jsdom 30, the style of 100 buttons took 24 ms with 100 rules and 481 ms with 1,600. So the cost was elements, times parents, times rules, and a bigger page made all three bigger at once.

## What a profiler shows, and what it doesn't

The usual tool for a slow test is a profiler. It stops the program many times a second, writes down where it was, and says at the end that 70% of the time was spent in this function.

That is very useful, but it answers *where the time went*, and not *why it grows*. Profile a test of a small page and then of one that is bigger in all three ways, and both times `getComputedStyle` is at the top. The picture is bigger, and that's all. The fact that matters, that a page twice as big costs far more than twice as much, is in neither picture. It is only in the difference between them.

<!-- figure: profiles -->

So, to see growth, you have to measure at two sizes and compare. A factor of a hundred is easy to see with a stopwatch. The hard cases are the small ones, such as a test that takes 2.6 times as long when the data doubles, where a straight line would take 2. Times change with the machine: the laptop gets warm, a browser tab wakes up, the garbage collector comes at a bad moment, and a difference of 30% gets lost between two runs. And even a good stopwatch says only how much, but not which loop.

## Count instead of time

A count doesn't care about any of that. Every time a line runs, you add one to its counter, and we call one such run of a line a *visit*. If `isVisible` climbs through six parents, that's six visits of its line, on a fast laptop and a slow one, today and tomorrow.

You can write such a counter into one line by hand, or let a tool put one into every line before the code runs, which is what a coverage tool does. Then there are two questions that you can ask the counts:

- **What repeats?** Which loop makes the same visits in every round? Work that is done again and again with the same result is the usual sign of an answer that should have been kept and wasn't.
- **What grows?** Run the same code with a short list and with a long one. Did the work grow faster than the list?

Let's see what these two questions find, and then what they miss.

## Testing Library: waste is not growth

`getByRole('button')` is how most React tests find a button: by what it is, the way a screen reader would, and not by a CSS class. On a page with 800 rows it took 16.6 ms. Asking for a role that isn't there took 124.6 ms, because a failed search must look at every element before it can give up.

A profile found the cost first. To decide whether an element is a button, the query checks it against a list of rules, where a `<button>` is a button, an `<input type="submit">` is a button, and so on, for every role. It checked every element against every rule of every role, also the rules for tags that the element can never be, so a `<td>` was patiently asked whether it is an `<input type="submit">`.

There are 113 such rules, and every one of them starts with a tag name. So at most 20 of them can ever match one element (that's for `<input>`, which can be many things), and for a `<button>` only one can.

Then we counted the visits in a smaller test of the same query, with a page of eight buttons, using [Variance Authority](../README.md), the tool we build, because it keeps the rounds of a loop apart, and asked what repeats. That matching loop came first: 8 rounds, one for each button, with the same 218 visits in each. The first round is needed, so 7 × 218 = 1,526 visits were work done again. The fix groups the rules by tag once, and checks an element only against the rules for its own tag:

| 800 rows | before | after |
| --- | --- | --- |
| `getByRole` | 16.6 ms | 8.4 ms |
| `getAllByRole` | 14.2 ms | 7.2 ms |
| `getByRole` that finds nothing | 124.6 ms | 58.0 ms |

A faster search is only worth something if it gives the same answers, so we compared the role of every element on our test pages with the old code and the new. That was 7,260 elements, under jsdom 20, 30 and 31, and not one difference.

Here the question "what grows?" said nothing, and that was mostly the right answer. With more rows, the query's work goes up in a straight line: twice the rows, twice the work. It was doing too much, but always the same too much. *Waste* and *growth* are two different illnesses. Waste makes everything slower by the same factor, while growth makes the big cases slower and slower, and it is the one that turns a 4-second suite into a 4-minute one.

<!-- figure: shapes -->

There was a little growth hidden in it after all, only not along the rows. A search that finds nothing also checked, for every element, whether one of its parents hides it, and it asked again for each element, just like our twenty people in the office. So the cost grew with how deep the page is. With 200 rows nested 5 levels deep, a failed search took 18.9 ms, and 26.7 ms at 20 levels. With the fix, which keeps the answer for each parent during one search, it took 6.8 and 7.9 ms. If you only ever add rows, you'll never see this, because a count shows growth only along the size that you change. Keep that in mind, because it comes back below.

This change is in [a fork](https://github.com/thearnica/dom-testing-library/pull/1). It hasn't been offered to Testing Library yet, which has had an open issue about slow role queries since 2020.

## Back to focus-lock: a test that counts

Now back to the front door, and to how that loop was fixed. The [fix](https://github.com/theKashey/focus-lock/pull/24) kept each answer during one operation, so a parent shared by twenty buttons is asked once, not twenty times. One person goes down to look, and tells the others. In focus-lock's own tests, one operation went from 32 calls of `getComputedStyle` to 16, and with the focus already inside the dialog, from 24 to 8.

Tests that count how many times the expensive call happens came with the fix, and a few days later [one more](https://github.com/theKashey/focus-lock/pull/26) that fails if one more element costs more than it should. **It doesn't test the answer, it tests the amount of work.** And a few months after that, the same person who had found the problem [asked jsdom](https://github.com/jsdom/jsdom/issues/3234) to make `getComputedStyle` itself cheaper.

<!-- figure: kept -->

So the problem was attacked from both ends. In 2021 the libraries that call jsdom learned to call it less, and in 2026 jsdom 31 learned to answer faster: it [sorts CSS rules in advance](https://github.com/jsdom/jsdom/pull/4417) by what they could match, and [skips stylesheets](https://github.com/jsdom/jsdom/pull/4456) that can't apply, where it used to check every element against every rule. Both help, and neither makes the other unnecessary, because a cheap call made a million times is still a million calls.

## A square in a shop: related products

The last loop isn't in a library. It is the kind of code that any of us could write on a Tuesday, and it's the one where the question "what grows?" does its job.

A shop wants to show related products, and two products are related if they share at least three tags. So for every product you go through its tags, for every tag you go through the products that have it too, and you count what the two share:

```js
for (const product of products) {
  const shared = new Map();
  for (const tag of product.tags)
    for (const other of productsWith.get(tag))
      if (other !== product) shared.set(other, (shared.get(other) ?? 0) + 1);
  const close = [...shared].filter(([, count]) => count >= 3);
  related.set(product, close.map(([other]) => other));
}
```

This doesn't compare every product with every other. It only looks at those that have a tag in common, which is a sensible thing to do, and as long as tags are things like `linen` and `teapot`, each of them leads to a few products. But a shop also has tags like `new` and `sale`. If 40% of the products are on sale, then each of those walks through 40% of the whole shop, and with twice the products there are twice as many walks, each of them twice as long.

A test won't tell you, because a test has a shop with a dozen products in it. We made up such a shop, gave each product six tags from its own corner, let `new` and `sale` fall on 40% of the products each, and counted the visits of the innermost line. With 12 products there were 489, with 24 there were 1,133, and nobody would lose any sleep over that. Then we let the shop grow:

| Products | Visits | Time |
| --- | --- | --- |
| 1,000 | 387,432 | 13 ms |
| 2,000 | 1,463,042 | 48 ms |
| 4,000 | 5,505,882 | 187 ms |
| 8,000 | 21,567,417 | 773 ms |

Every time the shop doubles, the work is almost four times as much.

The way out is in the rule itself. Two related products share *three* tags. Take one product, and put its two most popular tags aside. Whatever it is related to must still share at least one of the tags that are left, because only two were taken away. So it's enough to look for candidates through the rarer tags, and to count the shared tags only for those candidates:

```js
for (const product of products) {
  const candidates = new Set();
  for (const tag of rarestFirst(product.tags).slice(0, -2))
    for (const other of productsWith.get(tag)) candidates.add(other);
  candidates.delete(product);
  related.set(product, [...candidates].filter((other) => sharedTags(product, other) >= 3));
}
```

| Products | Visits | Time |
| --- | --- | --- |
| 1,000 | 49,404 | 4 ms |
| 2,000 | 99,366 | 8 ms |
| 4,000 | 199,308 | 17 ms |
| 8,000 | 398,419 | 36 ms |

Now twice the products are twice the work, which is a straight line, and in all four shops the related products were the same as before.

<!-- figure: growth -->

This trick is called prefix filtering, and it's older than most online shops you use. It comes from database research on joining sets that are nearly the same ([Chaudhuri, Ganti and Kaushik, 2006](https://doi.org/10.1109/ICDE.2006.9)).

It isn't a cure for every shop, though. When there are only twelve tags in total and each product has eight of them, even the rarest tag is popular, and there is nothing left to skip. We tried that as well: with 4,000 products the simple version took 2.7 seconds and the clever one 4.1, because it did nearly the same walking and then the counting on top. And if your shop has 200 products and is going to stay like that, the simple version is the better one, since it's easier to read and nobody will ever wait for it.

## Not every slow test is growth: Immer

Immer is the warning we promised, because not every slow test is a loop inside a loop, and not every cost can be counted.

[Immer](https://github.com/immerjs/immer) lets you write `draft.todos[3].done = true` and gives you a new copy of the state with that one change, leaving the old state untouched. Redux uses it for its reducers, so every action in such an app goes through it.

Immer has a step that copies an object, because the new state needs a new object at every level above the change. For a plain object that step was one line, `{...base}`, which is what anybody would write. We took a record of 1,000 items keyed by number, the shape that Redux's entity helpers produce, and edited one item. In a fresh process it took 1.27 µs, and in a process that had already copied ten objects of other shapes, it took 67 µs. It is the same line and the same data, fifty times slower. (The *shape* of an object, for the JavaScript engine, is its list of keys. `{a, b}` and `{a, c}` have different shapes.)

The change that fixed it copies such records with `Object.assign({}, base)` instead. Editing one item of 1,000 fell from 66.7 µs to 1.30 µs, and one of 10,000 from 730 µs to 3.53 µs. In a real chat app's reducer, receiving a message with 5,000 already loaded fell from 363 µs to 1.80 µs.

Why is the spread slow? The timings fit this story: V8, the engine inside Node and Chrome, has a fast way to clone an object, and it uses it at that line only while the line has seen few shapes of object. After that it copies key by key, while `Object.assign` stays fast for number keys either way. We say "fit", because we read this from the timings and not from V8's source.

This isn't growth. Before the fix, ten times the items cost about eleven times the time, 66.7 against 730 µs, which is a straight line, made fifty times steeper by a cost that switched on once and stayed. And a count of lines would be the same in the fast process and in the slow one, since the same lines run, the same number of times. What changed is the path the engine takes *under* one line, and a count of lines can't see under a line. It was timings that found it, in a fresh process and a used one, and benchmarks at several sizes that confirmed it.

The fix isn't free everywhere, by the way. With ids that start at 8,000, or with gaps of 12 between them, editing got about 20% slower, and with string ids nothing changed. The [pull request](https://github.com/theKashey/immer/pull/1) lists all of it.

## Where it stops working

- **A count finds what repeats, on any machine and without a timer.** In Testing Library it put the cause first, though a profile had got there before it.
- **A count finds what grows, along the size that you change.** More products showed the square in the shop. More rows did not show that Testing Library's failed search gets slower on a deeper page.
- **It can't see under a line.** Immer's cost was in the engine, and the same lines run in the fast process and in the slow one.
- **It can't see inside a call that you didn't count.** Take a live list, such as the one `getElementsByTagName` returns, and read its `.length` after every `append`. That is how a test like the one at the beginning, which looks at the table after every row, gets a second loop. A counter in your own loop sees one read in each round, which looks like a straight line, while jsdom walks the whole page again on every read. Only a clock, or a counter inside jsdom, would show it.

## Take it home

There are three steps, and none of them needs more than you already have. The first says whether you have the problem, the second says where, and the third keeps it from coming back.

**1. Time it at three sizes.** Take the code a slow test calls, and hand it three sizes of input, each twice the last. Time every size a dozen times in one process and keep the fastest turn, because the slow turns are the machine and not the code.

```js
const fastest = (size) => {
  const input = makeRows(size);
  let best = Infinity;
  for (let turn = 0; turn < 12; turn++) {
    const start = performance.now();
    work(input);
    best = Math.min(best, performance.now() - start);
  }
  return best;
};
const [a, b, c] = [1000, 2000, 4000].map(fastest);
console.log((c - b) / (b - a));
```

Use three sizes, not two, because every piece of code has a fixed cost at the start. The script compares what each doubling *adds*, and so the fixed cost drops out. If it prints about 2, you have a straight line. If it prints about 4, there is a loop inside a loop somewhere, and it's worth finding before the data in your tests grows. Anything between is worth a second run at bigger sizes.

**2. Count the lines, to find which loop.** The stopwatch has said how much, and now you want to know where. Pick the innermost line you suspect, put a counter on it:

```js
globalThis.visits = (globalThis.visits ?? 0) + 1;
```

Then run the same three sizes, once each this time. Set `globalThis.visits` to zero before each size, and print it after. If the number doubles when the input doubles, that line is innocent, and you move the counter to the next one. If it goes up four times, you have found it, and you can read what it goes over. The line may well be in a library, so look into `node_modules` too, as long as you put it back afterwards. And if every line you count is innocent while the clock still says four, the cost is under a line or inside a call, as it was with Immer and with the live list.

When there are too many lines to suspect, let a tool count them all. A coverage report has the counts next to the lines, so two reports, for two sizes, are enough to compare. Even one report can tell you something: a line that ran far more often than you have elements may be doing the same work again and again.

**3. Keep it with a count.** Do what the focus-lock tests did, and count the expensive call instead of timing it. The same three sizes work here. This test counts the `getComputedStyle` calls that one role query makes on a table:

```js
test('style lookups grow in a straight line with the rows', () => {
  const original = window.getComputedStyle;
  let count = 0;
  window.getComputedStyle = (...args) => { count++; return original(...args); };
  const lookups = (rows) => {
    cleanup();
    render(<Table rows={rows} />);
    count = 0;
    screen.getAllByRole('row');
    return count;
  };
  try {
    const [a, b, c] = [100, 200, 400].map(lookups);
    expect(b - a).toBeGreaterThan(0);
    expect(c - b).toBeLessThanOrEqual(2.5 * (b - a));
  } finally {
    window.getComputedStyle = original;
  }
});
```

The first check makes sure the test counts something at all, because a count of zero passes every limit. The second lets the second doubling add up to 2.5 times what the first added, where a straight line adds twice as much and a loop inside a loop four times. And since a count gives the same answer on every machine, this test doesn't fail because CI was busy.

In DOM code, look first for live lists in loops: `getElementsByTagName`, `getElementsByClassName`, `children` and `childNodes`, read again after every change. If you only need the count, keep it yourself, or take a list that doesn't follow the page, such as `querySelectorAll`, after the loop.

And when a profile shows you a hot function, ask it one more question: is it hot because it is slow, or because something calls it once for every row, like our twenty people at the front door?

## How this was run

Run in December 2026, on an Apple M4 Max with Node 26.13. Times move with how busy the machine is, by ten per cent and more between runs, so read them as rough sizes.

- Immer: the [pull request](https://github.com/theKashey/immer/pull/1) against version 11.2.15, timings in a process that had already copied other shapes, the fastest of 40 turns. The chat reducer's figures are a median of three rounds, each the fastest of 12. Node 24.21 and Chromium 156 gain about the same; Node 22.22 doesn't change.
- Testing Library: the [fork's change](https://github.com/thearnica/dom-testing-library/pull/1), medians, 800 rows of a `span`, `label`, `input` and `button`, under jsdom 31.3.0. The comparison of roles ran under jsdom 20.0.0, 30.1.3 and 31.3.0, with SVG and upper-case elements among the 7,260.
- focus-lock: the code is from the base of its [fix](https://github.com/theKashey/focus-lock/pull/24), and the call counts are from that fix's tests. The 5 ms and 200 ms are from the issue, and jsdom 31's changes from its pull requests; we didn't run that code.
- jsdom 30.1.3: the style of 100 buttons under more and more rules of the form `.list .item`, measured on 17 December.
- The counts in Testing Library's matching loop were recorded with Variance Authority, which [writes down how often each line ran](../test-stories.md) in one test.
- The shop: made-up products, 24 December, the fastest of 12 runs up to 2,000 products and of 5 above that, both versions in one process. The shop with only twelve tags was run 3 times. The visits are counted in the line that goes through the products of a tag. Those of the second version don't include the counting of shared tags afterwards, but its times do. This makes the same shops, the empty `related`, and the three helpers that the listings use:

```js
let seed = 7;
const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;

const makeShop = (size) => {
  seed = 7;
  return Array.from({ length: size }, () => {
    const tags = new Set();
    const corner = Math.floor(random() * Math.ceil(size / 20));
    while (tags.size < 6) tags.add(`c${corner}-${Math.floor(random() * 12)}`);
    if (random() < 0.4) tags.add('new');
    if (random() < 0.4) tags.add('sale');
    return { tags: [...tags] };
  });
};

const products = makeShop(1000);
const related = new Map();
const productsWith = new Map();
for (const product of products)
  for (const tag of product.tags)
    productsWith.set(tag, [...(productsWith.get(tag) ?? []), product]);

const popularity = (tag) => productsWith.get(tag).length;
const rarestFirst = (tags) => [...tags].sort((a, b) => popularity(a) - popularity(b));
const sharedTags = (a, b) => a.tags.filter((tag) => b.tags.includes(tag)).length;
```
