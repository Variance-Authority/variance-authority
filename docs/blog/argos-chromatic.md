# Forty-four inserted rows, four image diffs

Somebody adds a notice at the top of a pricing page. Everything below moves down by 44 pixels. How many things changed? We gave the same two screenshots to two open-source image diffs and to [Variance Authority](../README.md), and read how [Argos](https://argos-ci.com) and [Chromatic](https://www.chromatic.com) describe their own handling of this case. The interesting decision is not how to compare two pixels. It is which two pixels to compare.

## The target: one notice and one button

The change is in our [visual review example](https://github.com/Variance-Authority/variance-authority/tree/main/examples/visual-review-case). A list of three pricing plans gets two edits: a notice appears above the list, and the *Choose* button of the second plan turns orange. The first edit resizes the screenshot from 480×288 to 480×332.

We like this case because it looks trivial. A person sees both edits at once. And the second edit, the one that may be a mistake, sits in the part of the page that moved.

## Comparing by position

[pixelmatch](https://github.com/mapbox/pixelmatch) and [odiff](https://github.com/dmtrKovalenko/odiff) compare each pixel with the one at the same position. pixelmatch refuses images of different sizes. When we padded the shorter one at the bottom, it counted 27,100 changed pixels. odiff accepts different sizes, and counted 50,761, or 32% of the picture. (They count differently by design: each has its own threshold and its own rule for an area that only one image has.)

Then we removed the 44 inserted rows by hand and compared again. pixelmatch counted 3,658 pixels, nearly all of them the button.

```mermaid
xychart-beta horizontal
  accTitle: Pixels that pixelmatch counts as changed, before and after the inserted rows are removed
  x-axis ["compared by position", "inserted rows removed"]
  y-axis "pixels" 0 --> 28000
  bar [27100, 0]
  bar [0, 3658]
  bar [0, 0]
  bar [0, 0]
```

The difference between those numbers is text that did not change and has only moved. In the first diff, the button is one red patch among many. A reviewer who has seen thirty of these this week will approve it.

## What the services do about a shift

We did not create accounts with either service, so this section is from their documentation, not from our runs.

**Chromatic** compares by position, with a [threshold](https://www.chromatic.com/docs/threshold) for colour and anti-aliased pixels ignored by default. For our case it has [page shift detection](https://www.chromatic.com/docs/page-shift-detection), in beta: if the new image is taller, it looks for at most two added blocks, each at least 30 pixels tall, and leaves the shift out of the diff. Our 44-pixel notice fits that description.

**Argos** [places images of different sizes](https://argos-ci.com/docs/learn/platform-fundamentals/how-argos-detects-visual-differences) at the top left without scaling, and counts the uncovered area as changed. When a block has moved vertically and its pixels are identical, Argos recognises the move and outlines it, and still counts it. It can also compare [ARIA snapshots](https://argos-ci.com/docs), so a change in structure is visible as text.

All three teams, ourselves included, arrived at the same conclusion: first explain the movement, then look at what is left. The differences are in what "explained" means. Chromatic removes the shift. Argos shows it and counts it.

## What variance does with it

variance aligns the rows before it compares them, so the result starts with the shift: 44 rows inserted in one place. What is left falls into regions, and it connects each region to the component that drew it:

```text
cause      ChooseButton — geometry, token
cause      Notice — added
cause      PlanCard — geometry, token
collateral PlanName — geometry
cause      Plans — geometry; box 0 × +44 px
collateral Price — geometry
```

`PlanName` and `Price` are listed as collateral: they moved and did nothing else. The button is named with its place on the page, "list item 2 of 3", and with the line of source that draws it.

There is a third edit in that list. `PlanCard` changed its border colour, from `rgb(226 226 226)` to `rgb(216 216 216)`. That is three lines, each one pixel high, in slightly different greys. We left it out of the description at the top of this post on purpose: did you see it in the list? It is below what most people see, and pixelmatch's default threshold ignores it. Whether you want to be told is a real question. Here the report names the property and both values, so it takes one second to dismiss.

None of this comes from better image comparison. It comes from [observing the page while it renders](../attribution.md), in your own test run. That is also the cost: with only two image files, variance has no components to name.

## What Argos and Chromatic do better

- **They are services, and review is a shared activity.** Baselines per branch, history, approval by a designer who has no checkout: both have spent years on this. Chromatic [documents its branching rules](https://www.chromatic.com/docs/branching-and-baselines) in detail, and they are worth reading even if you build your own.
- **Chromatic renders for you**, on machines where fonts and browsers are the same each time. variance uses your CI's browser, so keeping it constant is your job.
- **Both have tools for unstable images.** Argos can ignore a difference that keeps recurring. Chromatic [renders again](https://www.chromatic.com/docs/flake-filter) to filter noise. They see far more screenshots than one project ever will.
- **They need less from your setup.** Argos accepts any image, from any tool.

If your question is "who approves this, and where do they look", start with a service. If it is "which component did this, and is the rest only movement", that is the question variance is built for. A fuller comparison, including cost, is in [compare visual review](../compare-visual-review.md).

## How this was run

Run on 16 December 2026. The machine: M4 Max, 14 cores, 64 GB.

- pixelmatch 8.0.0 at its default threshold of 0.1, and odiff 4.5.1 at its defaults.
- variance's report is the one committed with the example, in `artifacts/report.txt`.
- Both vendors' pages were read on that date. Page shift detection is marked as beta and can change. If we describe either service incorrectly, [tell us](https://github.com/Variance-Authority/variance-authority/issues) and we will correct the post.
