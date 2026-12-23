# The second loop is not in your test

A test fills a table with 80 rows and checks it, and it takes a moment. Then somebody makes the table ten times bigger, and the test takes not ten times as long but about a hundred. You read the test again, looking for the loop inside the loop, and there isn't one. It adds a row, looks at the table and adds the next row, and every line looks innocent.

The second loop is there, only it is inside a library that the test calls. One call of it costs almost nothing. Only all the calls together are slow, and they get slower with every row you add.

We went looking for such loops in four projects: [react-focus-lock](https://github.com/theKashey/react-focus-lock), [Immer](https://github.com/immerjs/immer), [Testing Library](https://github.com/testing-library/dom-testing-library) and [Variance Authority](../README.md), the tool we build. Two of the four really had a loop inside a loop, and one of those two was ours. Once, counting found nothing at all, because the cost was in a place where counting can't look.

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

There is nothing wrong with `isVisible` either. It is an ordinary recursive function, the kind everybody writes, because it says exactly what the rule says: visible means "my parent is visible, and so am I". Its neighbours do the same. Testing Library's `getAllByRole` checks every element it finds for whether it is hidden, by [climbing through all its parents](https://github.com/testing-library/dom-testing-library/blob/main/src/role-helpers.js), and jsdom works out an inherited colour by [walking up the ancestors](https://github.com/jsdom/jsdom/blob/main/lib/jsdom/living/css/helpers/computed-style.js) until one has it. Each of these is right, and each is short on its own. The cost appears only when somebody calls it once for every element, from a loop that can't see what is inside.

In a browser, `getComputedStyle` is fast, and nobody noticed. In jsdom, the browser imitation that most JavaScript test runners use when a test needs a page, it was about 5 ms a call, as [the report](https://github.com/theKashey/react-focus-lock/issues/151) measured it, and a dialog with three buttons took 200 ms to render. Half a year before, another team had [found](https://github.com/theKashey/react-focus-lock/issues/125) that removing the component cut the time of their 83 tests from 110 to 50 seconds.

And one call wasn't a fixed price either. A bigger page usually has more styles, and until this year jsdom checked an element against every CSS rule on the page. In jsdom 30, the style of 100 buttons took 24 ms with 100 rules and 481 ms with 1,600. So the cost was elements, times parents, times rules, and a bigger page made all three bigger at once.

## What a profiler shows, and what it doesn't

The usual tool for a slow test is a profiler. It stops the program many times a second, writes down where it was, and says at the end that 70% of the time was spent in this function.

That is very useful, but it answers *where the time went*, and not *why it grows*. Profile a test of that dialog with 20 buttons and then with 200, and both times `getComputedStyle` is at the top, with about the same share. The picture is bigger, and that's all. The fact that matters, that ten times more buttons cost far more than ten times as much, is in neither picture. It is only in the difference between them.

<!-- figure: profiles -->

So, to see growth, you have to measure at two sizes and compare. A factor of a hundred is easy to see with a stopwatch. The hard cases are the small ones, such as a test that takes 2.6 times as long when the data doubles, where a straight line would take 2. Times change with the machine: the laptop gets warm, a browser tab wakes up, the garbage collector comes at a bad moment, and a difference of 30% gets lost between two runs. And even a good stopwatch says only how much, but not which loop.

## Count instead of time

A count doesn't care about any of that. Every time a line runs, you add one to its counter, and we call one such run of a line a *visit*. If `isVisible` climbs through six parents, that's six visits of its line, on a fast laptop and a slow one, today and tomorrow.

To count, something has to add a counter to every line before the code runs. Variance Authority does that as the test runner loads each file, and writes what it counted into a *story*, which is a record of which lines a test ran, in which order, and how often. You can ask a story two questions:

- **What repeats?** Which loop makes the same visits in every round? Work that is done again and again with the same result is the usual sign of an answer that should have been kept and wasn't.
- **What grows?** One function was called with short lists and with long ones. Did its work grow faster than the list?

Let's see what these two questions find, and what they miss, beginning with a miss.

## Not every slow test is growth: Immer

The first library we looked at turned out to be a warning, because not every slow test is a loop inside a loop, and not every cost can be counted.

[Immer](https://github.com/immerjs/immer) lets you write `draft.todos[3].done = true` and gives you a new copy of the state with that one change, leaving the old state untouched. Redux uses it for its reducers, so every action in such an app goes through it.

Immer has a step that copies an object, because the new state needs a new object at every level above the change. For a plain object that step was one line, `{...base}`, which is what anybody would write. We took a record of 1,000 items keyed by number, the shape that Redux's entity helpers produce, and edited one item. In a fresh process it took 1.27 µs, and in a process that had already copied ten objects of other shapes, it took 67 µs. It is the same line and the same data, fifty times slower. (The *shape* of an object, for the JavaScript engine, is its list of keys. `{a, b}` and `{a, c}` have different shapes.)

The change that fixed it copies such records with `Object.assign({}, base)` instead. Editing one item of 1,000 fell from 66.7 µs to 1.30 µs, and one of 10,000 from 730 µs to 3.53 µs. In a real chat app's reducer, receiving a message with 5,000 already loaded fell from 363 µs to 1.80 µs.

Why is the spread slow? The timings fit this story: V8, the engine inside Node and Chrome, has a fast way to clone an object, and it uses it at that line only while the line has seen few shapes of object. After that it copies key by key, while `Object.assign` stays fast for number keys either way. We say "fit", because we read this from the timings and not from V8's source.

This isn't growth. Before the fix, ten times the items cost about eleven times the time, 66.7 against 730 µs, which is a straight line, made fifty times steeper by a cost that switched on once and stayed. And a story of this test would look exactly the same before and after, since the same lines run, the same number of times. What changed is the path the engine takes *under* one line, and a count of lines can't see under a line. It was timings that found it, in a fresh process and a used one, and benchmarks at several sizes that confirmed it.

The fix isn't free everywhere, by the way. With ids that start at 8,000, or with gaps of 12 between them, editing got about 20% slower, and with string ids nothing changed. The [pull request](https://github.com/theKashey/immer/pull/1) lists all of it.

So counting can be blind. Where can it see what a stopwatch can't? The next two libraries run in every React test that uses a page.

## Testing Library: waste is not growth

`getByRole('button')` is how most React tests find a button: by what it is, the way a screen reader would, and not by a CSS class. On a page with 800 rows it took 16.6 ms. Asking for a role that isn't there took 124.6 ms, because a failed search must look at every element before it can give up.

A profile found the cost first. To decide whether an element is a button, the query checks it against a list of rules, where a `<button>` is a button, an `<input type="submit">` is a button, and so on, for every role. It checked every element against every rule of every role, also the rules for tags that the element can never be, so a `<td>` was patiently asked whether it is an `<input type="submit">`.

There are 113 such rules, and every one of them starts with a tag name. So at most 20 of them can ever match one element (that's for `<input>`, which can be many things), and for a `<button>` only one can.

Then we recorded a story of a smaller test of the same query, with a page of eight buttons, and asked it what repeats. It put that matching loop first: 8 rounds, one for each button, with the same 218 visits in each. The first round is needed, so 7 × 218 = 1,526 visits were work done again. The fix groups the rules by tag once, and checks an element only against the rules for its own tag:

| 800 rows | before | after |
| --- | --- | --- |
| `getByRole` | 16.6 ms | 8.4 ms |
| `getAllByRole` | 14.2 ms | 7.2 ms |
| `getByRole` that finds nothing | 124.6 ms | 58.0 ms |

A faster search is only worth something if it gives the same answers, so we compared the role of every element on our test pages with the old code and the new. That was 7,260 elements, under jsdom 20, 30 and 31, and not one difference.

Here the question "what grows?" said nothing, and that was mostly the right answer. With more rows, the query's work goes up in a straight line: twice the rows, twice the work. It was doing too much, but always the same too much. *Waste* and *growth* are two different illnesses. Waste makes everything slower by the same factor, while growth makes the big cases slower and slower, and it is the one that turns a 4-second suite into a 4-minute one.

<!-- figure: shapes -->

There was a little growth hidden in it after all, only not along the rows. A search that finds nothing also checked, for every element, whether one of its parents hides it, and it asked again for each element, just like our twenty people in the office. So the cost grew with how deep the page is. With 200 rows nested 5 levels deep, a failed search took 18.9 ms, and 26.7 ms at 20 levels. With the fix, which keeps the answer for each parent during one search, it took 6.8 and 7.9 ms. Our question "what grows?" missed this, because it compares calls by the length of a list, and depth isn't a list that anybody passes in. Keep that in mind, because it comes back below.

This change is in [a fork](https://github.com/thearnica/dom-testing-library/pull/1). It hasn't been offered to Testing Library yet, which has had an open issue about slow role queries since 2020.

## Back to focus-lock: a test that counts

Now back to the front door, and to how that loop was fixed. The [fix](https://github.com/theKashey/focus-lock/pull/24) kept each answer during one operation, so a parent shared by twenty buttons is asked once, not twenty times. One person goes down to look, and tells the others. In focus-lock's own tests, one operation went from 32 calls of `getComputedStyle` to 16, and with the focus already inside the dialog, from 24 to 8.

Tests that count how many times the expensive call happens came with the fix, and a few days later [one more](https://github.com/theKashey/focus-lock/pull/26) that fails if one more element costs more than it should. **It doesn't test the answer, it tests the amount of work.** And a few months after that, the same person who had found the problem [asked jsdom](https://github.com/jsdom/jsdom/issues/3234) to make `getComputedStyle` itself cheaper.

<!-- figure: kept -->

So the problem was attacked from both ends. In 2021 the libraries that call jsdom learned to call it less, and in 2026 jsdom 31 learned to answer faster: it [sorts CSS rules in advance](https://github.com/jsdom/jsdom/pull/4417) by what they could match, and [skips stylesheets](https://github.com/jsdom/jsdom/pull/4456) that can't apply, where it used to check every element against every rule. Both help, and neither makes the other unnecessary, because a cheap call made a million times is still a million calls.

## Our own square: which subjects hold each other

The last loop was in our own code, and it is the one where the question "what grows?" did its job.

Variance Authority can compare the stories and pages that a UI suite renders with each other, a reading we call [composition](../composition.md). Each of them, a *subject*, is a set of component renderings: this button with this label, this header with this title. When a small subject has nine tenths of its renderings inside a big one, the small one is a piece of the big one, as the chip story is inside the footer story, which is inside the page.

The function that finds those pieces, `piecesOf`, did what most of us would write first, and what we did write. For each subject, for each of its renderings, it walked every other subject that has that rendering too, and counted what the two share. That's fine while most renderings belong to one subject. But one button that 40% of the subjects show makes every subject walk 40% of all the others, so twice the subjects means four times the walks.

Its tests didn't show it, because each of them handed it a few subjects, and it was fast. We found it by asking "what grows?" of about a thousand stories that our own test suite had recorded. `variance story --growth` compares the calls of each function, across all those tests, by the length of the list each call was handed. It put `piecesOf` first, right at the top of our own list: a call handed 10 subjects made 39 visits, and a call handed 12 made 111. That is a fifth more input, and almost three times the work. Fitted over all its calls, the work grew like n to the power 1.7.

Twelve subjects are nothing, so we generated bigger suites. Each subject had 12 renderings of its own, plus some of six shared ones, each shared one shown by 40% of the subjects:

| subjects | before | after |
| --- | --- | --- |
| 1,000 | 38 ms | 7 ms |
| 2,000 | 171 ms | 14 ms |
| 4,000 | 748 ms | 30 ms |
| 8,000 | 3,266 ms | 59 ms |

Before, every doubling cost four times as much as the step before it, and 8,000 subjects took more than three seconds. After, every doubling costs twice as much, which is a straight line.

<!-- figure: growth -->

The fix came from the nine-tenths rule itself. If a small subject has nine tenths of its renderings inside a big one, the two must share at least one of the small subject's rarest renderings, because there isn't room to miss all of them. So a subject is now compared only with the subjects that have one of its rarest renderings, and the button that 40% of them show is followed only from a subject that has little else. This is called prefix filtering, and we didn't invent it. It comes from database research on joining sets that are nearly the same ([Chaudhuri, Ganti and Kaushik, 2006](https://doi.org/10.1109/ICDE.2006.9)). The answer didn't change, and a test compares it with a count of every pair.

It isn't a cure for every suite. When subjects are made almost only of shared renderings, even the rarest ones are common, and the time still grows with the square: 8,000 such subjects went from 7.2 to 1.7 seconds, not to 59 ms. And no real project was timed. How much a real suite gains depends on how much its subjects share.

## Where it stops working

- **A count finds what repeats, on any machine and without a timer.** In Testing Library it put the cause first, though a profile had got there before it.
- **A count finds what grows, where a list is handed in.** `piecesOf` looked fast in every test, and only the calls of many tests side by side showed the square, with no timer at all.
- **It can't see under a line.** Immer's cost was in the engine, and the lines that ran were the same before and after.
- **It can't see growth between calls.** Take a live list, such as the one `getElementsByTagName` returns, and read its `.length` after every `append`. jsdom walks the whole page again on every read, but no call is handed a list, because the list is the page, and it grows between the calls. Work that grows with the depth of a page, as in the failed role search, is the same. To see either, you have to compare runs at different sizes yourself, and that's an [open issue](https://github.com/Variance-Authority/variance-authority/issues/2712).
- **It can't see what it doesn't record.** Code that a test loads with `require()` is missing from a story today, and the story doesn't say so, which is [another issue](https://github.com/Variance-Authority/variance-authority/issues/2711).

## Take it home

There are three steps, and we begin with the cheapest. The first needs nothing but a stopwatch, the second needs Variance Authority, and the third keeps the problem from coming back.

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

**2. Count the lines, to find which loop.** The stopwatch has said how much, and now you want to know where. To have every line counted, set up the recording for your test runner as [recording a story](../test-stories.md#record-one) shows, and record tests that hand the code lists of different lengths: a test with 6 rows and one with 12 is enough. Then ask what grew:

```bash
VARIANCE_AUTHORITY_STORY=1 <your test command> src/table.test.tsx
variance story --file src/table.test.tsx --growth
```

Each row of the answer is a function whose work grew faster than the list it was handed, with the two calls it compared and the lines that made the extra visits. That's how `piecesOf` came up: 10 subjects, 39 visits; 12 subjects, 111. For work that is done again rather than work that grows, ask a single test, by its name: `variance story --name "<the test>" --repeats`. That's how the Testing Library loop came up, with its 218 visits in every round. Both answers are counts, so they are the same on every machine, and both are places to read rather than verdicts, so open the lines and ask what they go over.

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
- `piecesOf`: the [issue](https://github.com/Variance-Authority/variance-authority/issues/2690) and the [fix](https://github.com/Variance-Authority/variance-authority/pull/2693). The growth reading ran over about a thousand stories recorded before the fix; the fit of n to the power 1.7 is over calls handed 1 to 12 subjects. Timings are the fastest of five turns, the old and the new code in one process, taking turns, with a load average of about 13. The generated suite is in the pull request.
