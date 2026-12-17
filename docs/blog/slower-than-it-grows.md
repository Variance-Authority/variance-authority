# Why does a test get slower faster than it grows?

A test fills a table with 80 rows and checks it. It takes a moment. Somebody makes the table ten times bigger, and the test takes not ten but about a hundred times as long. Nothing in the test loops twice. It adds a row, looks at the table, adds the next row. Every line looks innocent.

The second loop is there, only not in the test. It is inside a library the test calls, and one call of it costs almost nothing. Only all the calls together are slow, and they get slower with every row you add.

We went looking for such loops in three libraries that many test suites lean on: [Immer](https://github.com/immerjs/immer), [Testing Library](https://github.com/testing-library/dom-testing-library) and [jsdom](https://github.com/jsdom/jsdom). We found one in each, but each time in a different way. Once, counting found nothing, because the cost was where counting cannot look.

## A loop you can't see

Here is the smallest version of the puzzle. It runs in jsdom, the browser imitation that most JavaScript test runners use when a test needs a page:

```js
const list = root.getElementsByTagName('p');
for (let i = 0; i < n; i++) {
  root.append(document.createElement('p'));
  list.length;
}
```

One loop, `n` rounds. Each round adds one paragraph and asks how many there are. With 100 paragraphs this takes about 2.4 milliseconds in jsdom 31. With 1,600, sixteen times as many, it takes about half a second: two hundred times as long.

Where is the second loop? In the word *live*. `getElementsByTagName` doesn't give you a list of the paragraphs that exist now. It gives you a window onto the page, and the window always shows the page as it is. Add a paragraph, and the list has one more, without anybody asking.

To keep that promise, jsdom must count the paragraphs again after any change. It does keep the answer, so asking twice in a row is cheap. But every `append` changes the page, and the kept answer is thrown away. So the next `.length` walks through the whole page again. In round 1 it walks over one paragraph, in round 2 over two, in round 1,600 over 1,600. Together that is about 1,600 × 1,600 ÷ 2, more than a million steps, for a loop that looks like 1,600.

Think of a painter who paints the stripe down the middle of a road, and leaves the paint can where he started. For every stripe he walks back to the can. The tenth walk is ten stripes long, the hundredth is a hundred. Each walk is short when he makes it, and nothing he does is wrong. But each day he paints fewer stripes than the day before, because he spends the day walking.

## What a profiler shows, and what it doesn't

The usual tool for a slow test is a profiler. It stops the program many times a second and writes down where it was. At the end it says: 70% of the time was spent in this function.

That's very useful. But it answers *where the time went*, and not *why it grows*. Profile the loop above with 80 paragraphs and with 800. Both times the same function is at the top, with about the same share. The picture is ten times bigger, and that's all. The fact that matters, that ten times more paragraphs cost a hundred times more, is not in either picture. It is only in the difference between them.

So, to see growth, you have to measure at two sizes and compare. A factor of a hundred is easy to see with a stopwatch. The hard cases are the small ones: a test that takes 2.6 times as long when the data doubles, where a straight line would take 2. Times change with the machine. The laptop gets warm, a browser tab wakes up, the garbage collector comes at a bad moment, and a difference of 30% gets lost between two runs. And a stopwatch says how much, but not which loop.

## Count instead of time

A count doesn't care about any of that. Every time a line runs, add one to its counter. We call one such run of a line a *visit*. If the `.length` in our loop walks over 50 paragraphs, that's 50 visits of the line that steps to the next paragraph, on a fast laptop and a slow one, today and tomorrow.

To count, something has to add a counter to every line before the code runs. [Variance Authority](../README.md), the tool we build, does that as the test runner loads each file, and writes what it counted into a *story*: a record of which lines a test ran, in which order, and how often. You can ask a story two questions:

- **What repeats?** Which loop makes the same visits in every round? Work that is done again and again with the same result is the usual sign of an answer that should have been kept and wasn't.
- **What grows?** One function was called with short lists and with long ones. Did its work grow faster than the list?

Those are the questions. Now let's see what they find, and what they miss.

## Not every slow test is growth: Immer

Before the loops, a warning, from the first library we looked at. Not every slow test is a loop inside a loop, and not every cost can be counted.

[Immer](https://github.com/immerjs/immer) lets you write `draft.todos[3].done = true` and gives you a new copy of the state with that one change, leaving the old state untouched. Redux uses it for its reducers, so every action in such an app goes through it.

Immer has a step that copies an object: the new state needs a new object at every level above the change. For a plain object that step was one line, `{...base}`. In a record of 1,000 items keyed by number, the shape that Redux's entity helpers produce, editing one item took 1.27 µs in a fresh process. In a process that had already copied ten objects of other shapes, it took 67 µs. The same line, the same data, fifty times slower. (The *shape* of an object, for the JavaScript engine, is its list of keys. `{a, b}` and `{a, c}` have different shapes.)

The change that fixed it copies such records with `Object.assign({}, base)` instead. Editing one item of 1,000 fell from 66.7 µs to 1.30 µs, and one of 10,000 from 730 µs to 3.53 µs. In a real chat app's reducer, receiving a message with 5,000 already loaded fell from 363 µs to 1.80 µs.

Why is the spread slow? The timings fit this story: V8, the engine inside Node and Chrome, has a fast way to clone an object, and it uses it at that line only while the line has seen few shapes of object. After that it copies key by key. `Object.assign` stays fast for number keys either way. We say "fit", because we read this from the timings and not from V8's source.

This isn't growth. Before the fix, ten times the items cost about eleven times the time, 66.7 against 730 µs: a straight line, made fifty times steeper by a cost that switched on once and stayed. And here is the point. A story of this test would look exactly the same before and after. The same lines run, the same number of times. What changed is the path the engine takes *under* one line, and a count of lines can't see under a line. Timings found it, in a fresh process and a used one, and benchmarks at several sizes confirmed it.

The fix isn't free everywhere, by the way. With ids that start at 8,000, or with gaps of 12 between them, editing got about 20% slower, and with string ids nothing changed. The [pull request](https://github.com/theKashey/immer/pull/1) lists all of it.

So that's the question for the rest of the way: if counting can be blind like this, where can it see what a stopwatch can't? The next two libraries run in every React test that uses a page.

## Testing Library: waste is not growth

`getByRole('button')` is how most React tests find a button: by what it is, the way a screen reader would, not by a CSS class. On a page with 800 rows it took 16.6 ms. Asking for a role that isn't there took 124.6 ms, because a failed search must look at every element before it can give up.

A profile found the cost first. To decide whether an element is a button, the query checks it against a list of rules: a `<button>` is a button, an `<input type="submit">` is a button, and so on, for every role. It checked every element against every rule of every role, also the rules for tags that the element can never be. A `<td>` was asked whether it is an `<input type="submit">`.

There are 113 such rules, and every one of them starts with a tag name. So at most 20 of them can ever match one element (that's for `<input>`, which can be many things), and for a `<button>` only one can.

Then we recorded a story of a smaller test of the same query, with a page of eight buttons, and asked it what repeats. It put that matching loop first: 8 rounds, one for each button, with the same 218 visits in each. The first round is needed, so 7 × 218 = 1,526 visits were work done again. The fix groups the rules by tag once, and checks an element only against the rules for its own tag:

| 800 rows | before | after |
| --- | --- | --- |
| `getByRole` | 16.6 ms | 8.4 ms |
| `getAllByRole` | 14.2 ms | 7.2 ms |
| `getByRole` that finds nothing | 124.6 ms | 58.0 ms |

A faster search is only worth something if it gives the same answers. We compared the role of every element on our test pages with the old code and the new: 7,260 elements, under jsdom 20, 30 and 31, and not one difference.

Here the question "what grows?" said nothing, and that was mostly the right answer. With more rows, the query's work goes up in a straight line: twice the rows, twice the work. It was doing too much, but always the same too much. *Waste* and *growth* are two different illnesses. Waste makes everything slower by the same factor. Growth makes the big cases slower and slower, and it is the one that turns a 4-second suite into a 4-minute one.

There was a little growth hidden in it after all, only not along the rows. A search that finds nothing also checked, for every element, whether one of its parents hides it, and it asked again for each element. So the cost grew with how deep the page is. With 200 rows nested 5 levels deep, a failed search took 18.9 ms, and 26.7 ms at 20 levels. With the fix, which keeps the answer for each parent during one search, it took 6.8 and 7.9 ms. Our question "what grows?" compares calls by the length of a list, and depth isn't a list that anybody passes in. Keep that in mind; it comes back below.

This change is in [a fork](https://github.com/thearnica/dom-testing-library/pull/1). It hasn't been offered to Testing Library yet, which has had an open issue about slow role queries since 2020.

## jsdom: where the second loop lives

Under Testing Library sits jsdom. Version 31 [replaced](https://github.com/jsdom/jsdom/pull/4417) the part that works out which CSS rules apply to an element. We asked one question again and again: the computed style of 100 buttons, on pages with more and more rules of the form `.list .item`.

| rules on the page | 100 | 400 | 1,600 |
| --- | --- | --- | --- |
| jsdom 30 | 24 ms | 91 ms | 481 ms |
| jsdom 31 | 2.0 ms | 2.3 ms | 7.8 ms |

Look along the rows, not down the columns. In jsdom 30, four times the rules cost four times the time, then five times. Every element was checked against every rule. In 31 the rules are sorted in advance by what they could match. Its time still grows, 3.4 times from 400 to 1,600 rules, but at a few milliseconds instead of hundreds.

A later change did the same for stylesheets. Tools that put CSS into JavaScript, such as Emotion and styled-components, often add one small stylesheet per component, so a page in a test can have hundreds. Until November, jsdom looked through each of them for every element. Now it [looks only at the ones that could apply](https://github.com/jsdom/jsdom/pull/4456). With 512 sheets, one style question fell from 81.6 to 5.9 µs, by jsdom's own benchmark.

Our own 64 test files that run in jsdom hardly changed as a whole, because most of them never ask for a style. The files that do ask got faster: one from 132 to 68 ms, another from 125 to 71 ms.

## Five years earlier, the same walk

This isn't a new story. In May 2021 somebody [noticed](https://github.com/theKashey/react-focus-lock/issues/151) that a React component with three buttons took 200 ms to render in jsdom. The component was [react-focus-lock](https://github.com/theKashey/react-focus-lock), which keeps the keyboard inside a dialog. To know which elements you can tab to, it asked for each one whether it is hidden. And to know that, it called `getComputedStyle` on the element and on all of its parents, about 5 ms a call in jsdom at that time, as the report measured it. Half a year before, another team had [found](https://github.com/theKashey/react-focus-lock/issues/125) that removing the component cut the time of their 83 tests from 110 to 50 seconds.

The same walk again, elements times parents. The [fix](https://github.com/theKashey/focus-lock/pull/24) kept each answer during one operation, so a parent shared by twenty buttons is asked once, not twenty times. Tests that count how many times the expensive call happens came with the fix, and a few days later [one more](https://github.com/theKashey/focus-lock/pull/26) that fails if one more element costs more than it should. Not a test of the answer, a test of the amount of work. And a few months after that, the same person who had found the problem [asked jsdom](https://github.com/jsdom/jsdom/issues/3234) to make `getComputedStyle` itself cheaper.

So the problem was attacked from both ends. In 2021 the libraries that call jsdom learned to call it less. In 2026 jsdom learned to answer faster. Both help, and neither makes the other unnecessary: a cheap call made a million times is still a million calls.

## Pointing the counter inside jsdom

Back to the loop from the beginning of this post. It is still there in jsdom 31. It isn't a mistake in jsdom: a live list is what the standard asks for, and browsers have the same problem. They are just much faster at walking a page. In a test it bites, because tests love exactly this shape: add a row, check the count, add a row, check the count.

So far the story only confirmed what a profile had already found. Could it find a cause on its own? We took the loop and asked the story of that test what repeats.

**First try: 23 visits.** The whole test, 23 visits. All of them in jsdom's entry file. Our recorder, the part that adds the counters, skips `node_modules`, so we had copied jsdom's source into the project as if it were our own code. That wasn't enough. jsdom loads its parts with `require()`, and `require()` goes through Node directly, not through the test runner, where the recorder adds its counters. Everything behind the entry file was invisible.

Worse, nothing in the story said so. It looked like a test that did almost nothing. That is the most dangerous kind of mistake for a measuring tool: not a wrong answer, but a confident empty one.

**Second try: jsdom in one file.** We bundled all of jsdom into one ES module, which the recorder does read. Now the stories had 14,845 visits at n = 10, 21,439 at 20, 39,129 at 40 and 92,509 at 80. "What repeats?" on the test with n = 80 put jsdom's `descendantsToArray` first, then the live collection's query: 80 rounds, one for each `.length`, each starting with the same visits. That is the painter going back to the can, found without a stopwatch.

Notice what it saw and what it didn't. The walk itself is one paragraph longer in every round, so no two rounds are the same, and a question about *repeats* can't count it. What it can see is that the same walk is started 80 times.

**But "what grows?" said nothing.** And this time that's a gap, not a right answer. The question compares calls of one function by the length of the list each call was handed. Here no call is handed a list. Each call of `.length` gets nothing at all. The list is the page, and it grows *between* the calls. Every single call looks reasonable. Only the row of them together isn't.

## Reading growth from four numbers

The growth is there, though, in the four totals. You only have to subtract the right thing.

Every test first builds a new window, and that costs the same at every n. So look not at the totals but at what each doubling adds:

| n doubles | visits added | if the cost were a straight line |
| --- | --- | --- |
| 10 → 20 | 6,594 | 6,594 |
| 20 → 40 | 17,690 | 13,188 |
| 40 → 80 | 53,380 | 26,376 |

If the work were a straight line, each doubling would add twice what the one before added, because each adds twice as many paragraphs. It adds 2.7 times as much, then 3 times. For pure squares it would be 4 times. Both are in the mix: some work per paragraph, and the walk that grows with every paragraph. The walk wins more and more as n grows, and that's exactly what you'd expect of a loop inside a loop.

Four tests and a little arithmetic were enough. One story alone could not say it.

## Where it stops working

- **A count finds what repeats, on any machine and without a timer.** In Testing Library it put the cause first. In jsdom it did too, but only after we bundled jsdom by hand.
- **It didn't get there first.** In Testing Library the profile was first. The story confirmed it and named the loop more exactly.
- **It can't see under a line.** Immer's cost was in the engine, and the lines that ran were the same before and after.
- **It can't see what it doesn't record.** Code loaded with `require()` is missing from a story today, and the story doesn't say so. That's now an [issue](https://github.com/Variance-Authority/variance-authority/issues/2711).
- **It doesn't yet compare tests with each other.** Work spread over many calls, one call per item that each walks everything so far, is the most common square in DOM code. So is work that grows with depth, as in the failed role search. To see either, you have to compare runs at different sizes, as in the table above. That's the [second issue](https://github.com/Variance-Authority/variance-authority/issues/2712).

## Try it

You don't need any tool to look for growth in your own suite. Take a test that builds a list, a table or a page, and run it at three sizes, say 100, 200 and 400 rows. Use three, not two, because every test has a fixed cost at the start, and you want to subtract it, as we did above: look at what each doubling *adds*. If the second doubling adds about twice what the first added, the work grows in a straight line. If it adds about four times as much, there is a loop inside a loop somewhere, and it's worth finding before the data in your tests grows.

To keep it from coming back, do what the focus-lock tests did, and count the expensive call instead of timing it. The same three sizes work here. This test counts the `getComputedStyle` calls that one role query makes on a table:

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

The first check makes sure the test counts something at all; a count of zero passes every limit. The second lets the second doubling add up to 2.5 times what the first added: a straight line adds twice as much, a loop inside a loop four times. A count gives the same answer on every machine, so this test doesn't fail because CI was busy.

In DOM code, look first for live lists in loops: `getElementsByTagName`, `getElementsByClassName`, `children` and `childNodes`, read again after every change. If you only need the count, keep it yourself, or take a list that doesn't follow the page, such as `querySelectorAll`, after the loop.

And when a profile shows you a hot function, ask it one more question: is that function hot because it is slow, or because something calls it once for every row?

## How this was run

Run in December 2026, on an Apple M4 Max with Node 26.13. Times move with how busy the machine is, by ten per cent and more between runs, so read them as rough sizes.

- Immer: the [pull request](https://github.com/theKashey/immer/pull/1) against version 11.2.15, timings in a process that had already copied other shapes, the fastest of 40 turns. The chat reducer's figures are a median of three rounds, each the fastest of 12. Node 24.21 and Chromium 156 gain about the same; Node 22.22 doesn't change.
- Testing Library: the [fork's change](https://github.com/thearnica/dom-testing-library/pull/1), medians, 800 rows of a `span`, `label`, `input` and `button`, under jsdom 31.3.0. The comparison of roles ran under jsdom 20.0.0, 30.1.3 and 31.3.0, with SVG and upper-case elements among the 7,260.
- jsdom: 30.1.3 against 31.3.0, both measured again on 17 December; the first run gave 526 and 7.6 ms at 1,600 rules. The live list took 536 ms at 1,600 in 30 and 487 ms in 31. The [upgrade](https://github.com/Variance-Authority/variance-authority/pull/2710) has the timings of our 64 jsdom test files. The figures for 512 stylesheets are from that jsdom pull request, not ours.
- The focus-lock history is from its issues and pull requests; we didn't run that code.
- Stories were recorded with Variance Authority, jsdom bundled into one ES module with esbuild. The table of what each doubling adds is computed from the four totals, and the cost of a new window is taken to be the same at every n.
