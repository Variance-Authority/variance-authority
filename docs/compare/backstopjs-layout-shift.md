# BackstopJS and layout shift: when one banner fails the whole page

BackstopJS takes screenshots of the pages in your config and compares each one
with a reference image, pixel by pixel, so when something new pushes the page
down, everything below it differs. This page shows why, which settings help, and
what the comparison looks like when the images are first lined up by rows.

Take a pricing page with three cards. A pull request adds a notice above them,
which moves the cards 44 pixels down. The same pull request changes the button
of the recommended plan from dark grey to orange, which nobody intended, and
that button is what the comparison should show you.

Written in December 2026 from public sources. BackstopJS and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## One difference over all three cards

Suppose the scenario in `backstop.json` captures the pricing page as one
picture:

```json
{
  "label": "Pricing",
  "url": "http://localhost:3000/pricing",
  "selectors": ["document"],
  "misMatchThreshold": 0.1,
  "requireSameDimensions": true
}
```

The notice makes the new image taller, so `requireSameDimensions` fails it at
once. If you turn that setting off, the pixels are compared at the same
coordinates, which means that each card is now compared with whatever was 44
pixels higher. The difference covers all three cards, and the orange button is
somewhere inside it.

Raising `misMatchThreshold` does not separate the shift from the button either.
It is a percentage of the whole image, so a value that lets the shift pass also
lets the button pass.

## Give each card its own picture

Both settings judge the page as one image, so a card that moved differs just as
a card that changed does. What helps is to capture the cards by themselves:

```json
{
  "label": "Pricing cards",
  "url": "http://localhost:3000/pricing",
  "selectors": [".card"],
  "selectorExpansion": true
}
```

Now each card is its own image, so its place on the page has no effect, and only
the card with the orange button fails.

Three other options in the
[BackstopJS configuration](https://github.com/garris/BackstopJS) help with the
same problem:

- `removeSelectors` takes an element out of the layout, so a banner that comes
  and goes no longer pushes anything;
- `hideSelectors` makes an element invisible but keeps its space, so it is for
  an element that changes and does not move others;
- `backstop approve --filter` accepts some scenarios and not the rest. Without a
  filter, `approve` accepts every changed image from the last run.

Separate pictures cost you one thing: none of them shows the page as a whole, so
nothing checks the space between the cards.

## Keep the whole page and line up its rows

To keep the whole page in one picture and still find the button, the comparison
has to recognise the shift. A text diff already does this for a file: when you
add a line at the top, it does not mark everything below as changed. Variance
Authority compares images [in the same
way](../path-visual-review.md#a-shift-is-told-from-a-change). It finds the
inserted rows, and compares each remaining row with its old partner.

For the pricing page, it reports 44 inserted rows in one place, and then the
button as a difference of its own. It also sorts the components into two groups.
The button is a cause, because its own style changed, while the plan names and
prices are collateral: only their position changed, so you look at them last.

This needs more than a URL, because the names and the two groups come from the
running page and your React components, and the images are painted by a browser
that you install. "Collateral" is also not a promise that a component is
correct. The [pricing example](../../examples/visual-review-case/README.md) has
the whole report, for a page with one more change: the line under each card is
darker.

## When a URL is all you have

BackstopJS needs nothing from the application's code, so it suits a site that
you can only open by URL: a CMS, a site in PHP, or a production site that you
want to compare with staging through `referenceUrl`. Its `--docker` option gives
everybody the same browser.

Its README asks for a new maintainer. That does not break a suite that works
today, but consider it before you start a large new one.

If your failures are mostly shifts, change `selectors` first. That is a change
to one scenario, and it may be all you need: on the pricing page, the notice
still moves the cards 44 pixels down, and the only card that fails is the one
whose button turned orange.
