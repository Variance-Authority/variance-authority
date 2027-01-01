# Review a visual change

To review a change with [Variance Authority](README.md), start with
the [integration that captures the state](#1-connect-the-harness-that-already-reaches-the-state).
If you already have a [saved report](explain-variance.md#start-from-the-report),
use the example below to distinguish a change to a component from the
content it pushed down the page. Component names and source lines depend
on the [attribution available](attribution.md).

## What a change report gives you

The [visual-review example](../examples/visual-review-case/README.md) renders
three pricing cards and makes three edits: a notice is added above them, the
recommended plan's `Choose` button turns from charcoal to orange, and the rule
under every card is drawn a few shades darker. The notice pushes all three
cards 44 pixels down. Compared position by position, almost every row under
the notice differs, because each sits against the row that used to be there.
`variance ask describe --subject pricing-plans` answers with this headline:

```text
26,230 pixels differ across 2 strong regions in Notice, ChooseButton, and 3 faint regions, 1 changed in shape and 4 only in colour; 44 pixel rows inserted in 1 place, moving the content under them by up to 44 rows, and the subject resized from 480×288 to 480×332
```

Every line quoted below is from the example's committed
[`report.txt`](../examples/visual-review-case/artifacts/report.txt), that
command's answer for the run, and every picture is a file the run wrote beside
it.

### A shift is told from a change

<!-- figure: a-shift-is-told-from-a-change -->

Before any pixel is compared, the two images are aligned row by row, the way a
text diff aligns lines. The 44 rows of the notice have no partner in the
baseline, so they are inserted. The cards under them are compared with the rows
they were, 44 rows higher, and match, so their move costs no region: the
headline counts it as one insertion that moved the content under it. What still
differs is what the edits drew.

The run's [change sheet](../examples/visual-review-case/artifacts/images/pricing-plans.change.png) draws the alignment. Each row sits level with the row it
became, striped filler stands opposite the rows only the after side has, and a
blue arrow in the gutter runs beside the rows that only moved. The rows a change
spans are washed red on the before and green on the after, the inserted notice
is marked on the after side alone, and rows where nothing changed are folded
away, which is why the sheet has gaps.

The report then says which components changed by their own inputs and which
only moved. A component is a **cause** when its structure, text, accessible
name or declared styles changed, and **collateral** when only its box moved,
decided from the page, never from the pixels:

```text
components:
  cause      ChooseButton — geometry, token
      background-color (not declared) → rgb(255 74 25 / 1)
  cause      Notice — added
      paragraph "Prices change on 1 March." added
  cause      PlanCard — geometry, token
      border-bottom-color rgb(226 226 226 / 1) → rgb(216 216 216 / 1)
  collateral PlanName — geometry
  cause      Plans — geometry; box 0 × +44 px
  collateral Price — geometry
```

Every card sat 44 pixels lower and the list holding them grew by 44, so
`geometry` is on every line but the new notice's; what makes the button and the
card causes is the `token` beside it, their own declared colour. `Plans` shows
`geometry` alone and is a cause all the same: it gained the notice as a child,
and a change of structure is reported in the `geometry` band.
The plan names and prices are collateral: their text and styles are the same,
and they sit lower. Collateral is where to look last, not proof that a cause
moved it, since a size declared on the component itself is geometry too.

### Different changes are reported differently

<!-- figure: different-changes-are-reported-differently -->

Each region is graded by how far its pixels moved. The notice and the button
are **strong**: the headline names their components. The three darker rules
are **faint**, a colour moved a few shades: the headline counts them after the
strong ones. The run's [diff image](../examples/visual-review-case/artifacts/images/pricing-plans.diff.png) draws them apart: the button's changed pixels
red with its anti-aliased edges yellow, excused as text smoothing, the three
rules as thin pale red lines, and the inserted notice tinted so its text stays
legible. The HTML report draws a faint region's box dashed. [From a pixel to a line](attribution.md#how-strongly-it-changed)
owns the threshold.

Of the five regions, each also says whether its drawing changed or only its
colour. The
notice is new drawing, `1 changed in shape`; the button and the three rules kept
their edges and moved colour, `4 only in colour`.

Each component's line names the **bands** whose fingerprint changed:

- `a11y` — a role, accessible name, description or state changed: what a
  screen reader announces.
- `geometry` — boxes appeared, vanished, moved or resized, or the structure
  changed: tags, attributes, the boundaries between children. The names and
  prices changed in this band alone.
- `token` — declared style values changed, custom properties included, as the
  button's background and the cards' rule did.
- `content` — the component's text changed.

A fifth band, `texture`, is raster residue with no document counterpart, so no
component changes in it: it is counted on the region and the observation, as
[Sensitivity](sensitivity.md) says. Under a component, a declared style value
that changed is printed as `property from → to`. Layout values such as `width`
belong to `geometry` and get no such line. The values are compared as sets
across every instance of the component, so when one button of three turns
orange, the other two still declare charcoal: no value left the set, one joined
it, and the left side reads `(not declared)`. So a new notice, a recolour and a darker
rule are three kinds, not three pixel counts, and a
[sensitivity](sensitivity.md) can let a route test pass on `token` while it
still fails on `geometry`.

### Each region is connected to its component and the page

Below the components, the report lists the regions whose pixels differ. Each
carries its component's label, cause or collateral, and names the component
that rendered it, its landmark path in the page — the route a screen reader
takes to it — and the line the component is declared at:

```text
  cause      3670px at 360,156 104×40 — ChooseButton
      in main → region "Plans" → list item 2 of 3 → button "Choose"
      examples/visual-review-case/src/plans.js:64
```

You open `plans.js` at line 64, not the image. The landmark path tells this
button from the two that did not change without a selector.
[From a pixel to a line](attribution.md) owns how each hop is made.

The pull request hears the largest cause first. `variance comment` writes a
comment that opens with the first three causes, each with its line and a change
image under it, and counts the causes it leaves under the fold. A subject is
pictured once, so causes in one subject share its image. Under the fold the
comment lists each cause that has a changed region, with its line: the button
and the rules too, and not `Plans`, which has none. It counts the collateral
regions in one line, and any other region that no component owns in another. In
this run all three causes are in one subject, so its image stands under the
first. Their lines read:

```text
Cause: **`Notice`** at `examples/visual-review-case/src/plans.js:78`

Cause: **`ChooseButton`** at `examples/visual-review-case/src/plans.js:64`

Cause: **`PlanCard`** at `examples/visual-review-case/src/plans.js:91`
```

When the run was given a ref to read the diff from, with `variance run --against`,
the comment also raises each changed subject that no import path leads to from
the edited files. Its cause may be outside the diff, or in an edited file the
walk does not follow, so look for the reason before you accept it. On GitHub, the
action also puts the picture [on the edited file](placement.md#see-the-change-on-the-edited-file)
that the change leads back to, in the pull request's diff.

The example's [`comment.md`](../examples/visual-review-case/artifacts/comment.md)
is that comment for the run, and the
[`variance comment`](cli-reference.md#run-it-in-ci) reference owns
its options.

## 1. Connect the harness that already reaches the state

Use the harness that already prepares the UI. A CLI run produces a report
for review. A visual assertion in Playwright or Vitest Browser returns
evidence to the test. Each has its own [approval procedure](start.md#run-the-first-review-loop).
Keep the assertions that already work.

[Choose your integration](start.md)

## 2. Keep the comparisons steady

A change your code did not make costs the same review as one it did. The run
holds the page still before it reads it, and when a subject still moves it
varies one condition at a time to say whether time, the environment, the
component or leaked state moved it — evidence, never a retry.

[Holding a page still](stabilization.md), then
[Trace instability to its owner](flakiness.md).

## 3. Read a change down to the line that drew it

If a region includes a component and source line, inspect the declaration
and the inputs of that instance. If the region has only coordinates, check
what the capture and build supplied before attributing it to a component.

The images need no pull request comment. The run writes them into its images
directory, `images/` beside the report unless your config names another, and the
console line of a changed subject gives the paths of the ones it has: its change
sheet, its diff and the approved image it was compared against. Beside
them, the file ending in `.after.png` is what this run rendered, and what an accept makes the new
[baseline](placement.md). A new subject has only that one. In CI, the action's
[`report-page`](placement.md#the-whole-job) uploads one page with the images in it, and the
files themselves are there when your workflow uploads that directory. With a
`directory` store, the approved images are also under the store's `root`.

Accept the ones you have looked at by name. `variance accept <subject>…` takes
only the subjects you list, and the rest stay changed or new.

[From a pixel to a line](attribution.md)

## 4. Explain what the line does not

Check the [readings available in this report](information.md#the-named-evidence-producers).
The layout can change while the pixels agree. A comparison of browser
accessibility trees is available only when the producer measured it.

[Explain variance](explain-variance.md)

## 5. Decide what the build gates on

With changes explained and noise owned, the build can block on what changed
and hand the rest to whoever owns it.

[Gate a build on what changed](gates.md) and
[Add Variance Authority to what you already use](replacing.md).
