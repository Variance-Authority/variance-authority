# A/B testing: name what differs before you read the difference

[Variance Authority](README.md) compares two rendered designs so you can
check what a variant changes on screen. To isolate the effect of a feature
flag, change only the flag. If the data or the viewport also differs, the
comparison alone cannot tell you which caused the change.

To find out which version people prefer or how often they complete checkout,
use a field experiment. Record which version each participant saw and measure
the outcome you care about for each group.

A **subject** is one named UI state you asked for and can ask for again,
identified by a stable id like `story:checkout--empty`. Every pair below is two
readings, and each reading is of one subject.

## Every pair states what differs

There are two kinds of pair. In the first, A and B are **one subject, read
twice**, and something about the reading changed. In the second, A and B are
**two subjects**, and you declared how they differ.

### One subject, read twice

| A | B | What differs | What you get | Where it is explained |
| --- | --- | --- | --- | --- |
| the approved baseline | this run's capture | the revision | a verdict, and for `changed` the component and the `file:line` | [Verdicts](information.md#verdicts) |
| the first reading | `again`: the same page, read later | time | `unstable`, with the component and the band that differ | [Flakiness](flakiness.md) |
| the first reading | `alone`: a new page built from the same recipe | what ran on the page before it | `order-dependent` | [Flakiness](flakiness.md) |
| the state before an Act | the state after it | the Act | a transition effect | [Runtime scenarios](scenarios.md) |

Only the first row compares against something a person approved. `again` and
`alone` compare two readings from one run, and each of them changes exactly one
thing. `again` runs first. A page that differs from itself over time shows
nothing about what ran before it, so `alone` runs only when `again` found
the two readings in agreement.

### Two subjects, compared on purpose

| A | B | What differs | What you get | Where it is explained |
| --- | --- | --- | --- | --- |
| a subject | a variation of it: the same page with a flag, a scheme or a viewport changed | the one axis you declared | a digest of the difference between the two | [Variations](variations.md) |
| a subject | another subject that renders the same component, at the same commit | the page around the component | an **echo** when both render it the same way, a **divergence** when one props digest renders two ways | [Composition](composition.md) |
| the first state of one execution | the first state of another | the precondition your harness arranged | an Arrange variation | [Runtime scenarios](scenarios.md) |

None of these pairs uses a baseline, and none of them is a regression. A dark
page is darker than its light parent, and reporting that as a failure reports
the subject for existing. A variation changes no verdict, no exit code and
nothing `variance accept` does.

The same two kinds of pair apply to a unit test's
[stories](test-stories.md), the order in which one test ran the code. Its runs
that passed against its runs that threw are one test read again, where only the
run differs. Two setups you recorded under two labels, such as a flag off and
on, are compared on purpose, and the label names what differs.
[Choose the sides](test-stories.md#choose-the-sides) lists both.

## The same evidence means different things in each kind of pair

Take one component read twice. It was given the same props, the same context and
the same hook cells on both sides, and it rendered differently.

- **Both readings are of one subject.** That is a flake: nothing the component
  was given explains the new output.
- **The readings come from two subjects.** That is not a flake. The elements
  around a component decide where it sits, and no component receives its
  position as a prop, so two instances with the same inputs at two positions
  have contradicted nothing.

[`partingOf`](parting.md) — the comparison that names the input that sent two
readings apart — takes this as its third argument. `'same'` is the default and
means one subject read twice. `'elsewhere'` means two subjects, and a difference
at identical inputs then comes back as the slice `placed`, never `flake`. The
two arms of an experiment are two subjects on purpose, so compare them with
`'elsewhere'`. The slice `absorbed` is worth knowing for the same reason: an
input changed and the output did not, which for an experiment means a variant
was assigned and rendered nothing different. [What kind of difference
this is](parting.md#what-kind-of-difference-this-is) lists every slice.

<a id="a-pair-with-an-undeclared-difference-is-refused"></a>

## When is a pair refused?

An ambiguous link prevents comparison. Two linked subjects can have
different capture profiles. The comparison is limited to what both profiles
could measure.

- **Two painters.** The engine, the platform, the device scale, the fonts, the
  stabilization and the rasterization recipe together identify the renderer. A
  baseline and a capture that differ in any of them are compared, and the
  field that differs is named as the cause of whatever moved. [Which
  engine paints](compare-visual-review.md#32-capture-material-rendering-placement-and-which-engine-paints)
  explains why the engine is part of that identity.
- **A parent that names more than one subject.** A `variance-parent:` tag in
  short form that matches two subjects in the run is refused by name. It is not
  resolved by run order.
- **Two names for one coordinate.** A subject name lists its axes, and the
  [great green dragon rule](variations.md#link-by-name) says to write them in
  one fixed order, the way English says *great green dragon* and never *green
  great dragon*. Then each subject has one name and one parent.
  `checkout-dark-narrow` and `checkout-narrow-dark` break the rule: they are
  one subject written in two orders. When your configured name grammar reads
  two subject ids as the same point on every axis, both are refused by name.
  Without a grammar, nothing marks `dark` and `narrow` as axes,
  so nothing is refused: the two names become two subjects with one rendering
  and two baselines, and [suite composition](composition.md) reports them as
  two subjects that render the same way.
- **An experiment that picks its own arm.** A page that assigns its variant per
  browser context, such as a percentage rollout, is one subject id with two
  possible renderings. Two readings that land in different arms are reported
  `unstable`. The run does not guess that they were a variation.

Pairs are declared before the run, by whoever writes the subjects. Comparing two
subjects you choose after the run has finished is outside this surface.

## Compare the two arms of an experiment

1. **Name both designs.** In your [configured harness](start-cli.md), give the
   control and variant stable ids. For example, set the flag off in
   `story:checkout--default` and on in `story:checkout--new-flow`. Use the same
   checkout data, viewport and browser for both.
2. **Link the variant to the control before capture.** Add
   `tags: ['variance-parent:checkout--default']` to the variant's Storybook
   story, when that suffix identifies one subject. An ambiguous suffix is
   refused. You can also [link by name](variations.md#link-by-name) when the
   variant extends the control's id, as in `checkout` and `checkout-new-flow`.
3. **Capture both in one run.** Read the pair from the report with the
   variant's id.

   ```bash
   npm exec -- variance run --config variance.config.json
   npm exec -- variance ask variations --subject story:checkout--new-flow
   ```

Check the [reported difference](variations.md#what-a-linked-pair-reports)
against the [design goal](presentation.md#make-the-decision-the-evidence-supports).
For a new checkout label, look for a content change in the expected component.
`renders identically to` means the variant changed nothing the run could
measure. Check `unobserved here` and `narrowed here` for limits. If the pair
`was not compared`, correct the link or capture the missing state and rerun.

## What a pair compares

Every pair on this page compares documents before it compares pixels. A reading
is a [semantic snapshot](information.md#the-words): the normalized document
tree, with the cascade resolved to winning values. A difference is sorted into
bands — `a11y`, `geometry`, `token`, `content` and `texture` — and a raster is
compared only for a question the document cannot answer. A reading keeps a hash
per component per band, so each row above names a component and a band, and two
readings with equal digests cost a digest comparison and no paint. [Deciding at
the cheapest representation that can
decide](compare-visual-review.md#33-deciding-at-the-cheapest-representation-that-can-decide)
explains the order.
