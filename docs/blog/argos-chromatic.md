# Forty-four inserted rows, two image diffs

Somebody adds a notice at the top of a pricing page, and everything below moves down by 44 pixels. How many things changed? We gave the two screenshots to two open-source image diffs, pixelmatch and odiff. We gave the page itself, not only its picture, to [Variance Authority](../README.md) (`variance` from here on). We did not run [Argos](https://argos-ci.com) or [Chromatic](https://www.chromatic.com), and describe them from their documentation. Compared by position, the pictures differ in 27,100 pixels. With the 44 new rows taken out, they differ in 3,658. The rest of this post is about who takes the rows out, and what each tool says about content that only moved.

## The target: one notice, one button, three borders

The change is in our [visual review example](https://github.com/Variance-Authority/variance-authority/tree/main/examples/visual-review-case). A list of three pricing plans gets three edits:

1. A notice appears above the list. The screenshot grows from 480×288 to 480×332.
2. The *Choose* button of the second plan turns orange.
3. The border of every plan becomes slightly darker, from `rgb(226 226 226)` to `rgb(216 216 216)`.

A person sees the first two at once, and is unlikely to see the third. The second, the one that may be a mistake, is in the part of the page that moved.

## Comparing by position

[pixelmatch](https://github.com/mapbox/pixelmatch) and [odiff](https://github.com/dmtrKovalenko/odiff) compare each pixel with the one at the same position. pixelmatch refuses images of different sizes. When we padded the shorter one at the bottom, it counted 27,100 changed pixels:

| Where | Changed pixels |
| --- | --- |
| The notice | 3,155 |
| The button | 3,660 |
| The 44 rows added at the bottom | 1,065 |
| Everything else, which had only moved | 19,220 |

odiff accepts different sizes, and counted 50,761, or 32% of the picture. The two have different thresholds and different rules for an area that only one image has, so their totals are not comparable.

Then we removed the 44 inserted rows by hand and compared again. pixelmatch counted 3,658 pixels, nearly all of them the button.

```mermaid
xychart-beta horizontal
  accTitle: Pixels that pixelmatch counts as changed, before and after the inserted rows are removed
  x-axis ["compared by position", "inserted rows removed"]
  y-axis "thousand pixels" 0 --> 28
  bar [27.1, 0]
  bar [0, 3.7]
  bar [0, 0]
  bar [0, 0]
```

In the first diff, the button is one red patch among many, and about seven in ten of the red pixels are content that nobody edited. The border colour is in neither count: it is below pixelmatch's default threshold.

## What the services do about a shift

**Chromatic** compares by position, with a [threshold](https://www.chromatic.com/docs/threshold) for colour and anti-aliased pixels ignored by default. For our case it has [page shift detection](https://www.chromatic.com/docs/page-shift-detection), in beta: if the new image is taller, it looks for at most two added blocks, each at least 30 pixels tall, and leaves the shift out of the diff. Our 44-pixel notice fits that description.

**Argos** [places images of different sizes](https://argos-ci.com/docs/learn/platform-fundamentals/how-argos-detects-visual-differences) at the top left without scaling, and counts the uncovered area as changed. When a block has moved vertically and its pixels are identical, Argos recognises the move and outlines it, and still counts it. It can also compare [ARIA snapshots](https://argos-ci.com/docs), so a change in structure is visible as text.

Chromatic removes the shift from the diff. Argos shows it and counts it. Both are defensible: a moved block is sometimes the bug.

## What variance does with it

variance aligns the rows first, and then compares what is left. It connects each remaining region to the component that drew it. This is part of the report:

```text
44 pixel rows inserted in 1 place

cause      ChooseButton — geometry, token
    background-color (not declared) → rgb(255 74 25 / 1)
cause      Notice — added
cause      PlanCard — geometry, token
    border-bottom-color rgb(226 226 226 / 1) → rgb(216 216 216 / 1)
collateral PlanName — geometry
cause      Plans — geometry; box 0 × +44 px
collateral Price — geometry

cause      3670px at 360,156 104×40 — ChooseButton
    in main → region "Plans" → list item 2 of 3 → button "Choose"
    examples/visual-review-case/src/plans.js:64
```

A *cause* is where the report puts the start of a change. *Collateral* is a component that changed because something else did: `PlanName` and `Price` only moved. *Geometry* means its position or size is different, and *token* means a style value is.

All three edits are there, and the two texts that moved are separate from them. One line is wrong for a reader: `Plans` is listed as a cause, and nobody edited its style. It is the container, and it grew by 44 pixels because the notice was added inside it. Whether you want to be told about a grey that became 10 units darker depends on your project. Here you can decide by reading the property and both values.

Aligning the rows needs only the two images. The component names, the styles and the source line do not come from the images. They come from [observing the page while it renders](../attribution.md), in your own test run. Without that, with two files on disk, variance has no components to name.

## What Argos and Chromatic do better

- **They are services for a team.** Baselines per branch, history, and approval by a designer who has no checkout. Chromatic [documents its branching rules](https://www.chromatic.com/docs/branching-and-baselines) in detail, and they are worth reading even if you build your own.
- **Chromatic renders for you**, on machines where fonts and browsers are the same each time. variance uses your CI's browser, so keeping it constant is your job.
- **Both have tools for unstable images.** Argos can ignore a difference that keeps recurring. Chromatic [renders again](https://www.chromatic.com/docs/flake-filter) to filter noise.
- **Argos needs less from your setup.** It accepts any image, from any tool.

If your question is "who approves this, and where do they look", start with a service. If it is "which component did this, and is the rest only movement", variance is built for it. A fuller comparison, including cost, is in [compare visual review](../compare-visual-review.md).

## How this was run

Run on 16 December 2026.

- pixelmatch 8.0.0 at its default threshold of 0.1, and odiff 4.5.1 at its defaults.
- variance 0.39.0, built from source. We ran the example again, and its report was identical to the one committed as `artifacts/report.txt`. It is shortened here.
- Both vendors' pages were read on that date. We did not create an account with either, so we did not check how they treat these two screenshots. Page shift detection is marked as beta and can change. If we describe either service incorrectly, [tell us](https://github.com/Variance-Authority/variance-authority/issues) and we will correct the post.
