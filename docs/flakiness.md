# Flakiness

Visual regression becomes hard to trust when several different causes are all
reported as “flake.” When a subject changes, the run varies one condition at a
time: `again` holds the world and advances time to test whether the subject
drifts in place; when `again` agrees, `alone` rebuilds the world at the same time
to test whether the shared session changed it. These are evidence-producing
checks, **never retries**. A moving animation, a changed environment, an unstable
component, and leaked state need different responses; treating them alike leads
to tolerances that may quiet the report without explaining what happened.

The useful question for each cause of variance is:

> **Who can address this one, and what will it cost?**

Four answers are available. The tool can handle the cause by construction. The
renderer identity helps find a baseline and explain differences between painters.
A person can make a rule for an understood exception. Or the cause can remain
unresolved and arrive as a finding for investigation; some of those findings
are real changes whose source has not yet been located.

For each cause, first check whether the capture prevents it, whether a
difference in the environment explains it or whether your policy covers
it. An explanation alone can still leave a visual difference to review.

## Ways to address a cause

| Handled by | Meaning | Cost to you |
|---|---|---|
| **construction** | The change never reaches anything the run reads. No threshold, no config, nothing to tune. | none |
| **environment** | A different painter can explain the difference. A run that finds an approved image still compares it. | align the inputs or review the difference |
| **policy** | Both runs see it and both are right. Somebody has to decide. | one decision, once |
| **nothing** | It gets through. | fix the cause, or live with it |

A tolerance is the absence of all four. A tolerance large enough to swallow
rasterization noise is also large enough to swallow a small real change, and
nothing in the output tells you which one it just did.

## The causes, and who deals with each

The taxonomy of causes below is the industry's, and [Argos documents it
well](https://argos-ci.com/blog/screenshot-stabilization) — they are worth
reading. What differs here is the last column.

| Cause | Handled by | Notes |
|---|---|---|
| **Anti-aliasing, text smoothing** | construction | Glyph rasterization is not a property of the box tree, so a structure-and-style reading cannot see it at all — there is no threshold to tune because there is nothing to threshold. It shows up only in the image, which is why the image is the last reading rather than the only one. |
| **Device pixel ratio, retina runners** | environment | The renderer records `deviceScaleFactor`. Comparing a 2× image with a 1× baseline can show a size change even when the layout in CSS pixels matches. Pin the scale or give each intended size a separate subject. |
| **Different machine, GPU, driver** | environment | The renderer records the engine build, platform, scale, asserted fonts and recipe. The [comparison](information.md#verdicts) can name differences in those fields. A GPU or driver difference alone may have no such label. Use a [shared renderer](placement.md) to keep the painter consistent. |
| **Fonts substituted or absent** | environment, **and reported** | Check `variance doctor` and the report for missing fonts. Declare font hashes. If both machines substitute the same fallback, even an `unchanged` image can show the wrong face. A family that measures exactly like the fallback can be absent or a metric-compatible substitute. |
| **Dates, clocks, dynamic content** | policy, or **construction** if you can set the clock | Both runs change; both are right. Where the test can set the value, [freeze it](#freeze-what-the-run-does-not-set) and the cause stops existing. Where it cannot — a timestamp the server stamps, a build id baked into the bundle — the difference is what you mask: a pixel differ masks a *coordinate region*, which silences whatever else lands there and breaks the moment layout moves. We mask the *element* — or the *shape* of the difference, which follows a flake that moves — and report what each rule absorbed every run. [`ignores.md`](ignores.md). |
| **The host's timezone and locale** | **construction**, and environment | A date or a number formatted through `Intl` is a different string, and a different width, in another timezone or language. The pages the route and Storybook collectors read and the pages the renderer paints open in `UTC` and `en-US` rather than the host's, or in the `timezoneId` and `locale` your config declares, so two machines format one date the same way. So does the page the `variance` Playwright fixture hands your test, unless your Playwright config sets either. Both are in the key and the render identity, so an image painted in another timezone or language is compared against the baseline with the moved pair named as the cause. A browser your tests open themselves, and your Node process, are yours to pin ([a timezone and a locale](#the-rest-of-the-family)). |
| **Page chrome, status bars, scrollbars** | construction (partly) | Observation is clipped to the subject element, so anything outside it cannot appear in the image. Headless Chromium uses overlay scrollbars, so classic scrollbar reflow is outside what this CI environment observes. |
| **Animations mid-flight** | **construction** | There is a choice, and it decides which frame you review for the next year. `hold-animations` hands it to the browser at screenshot time, which fast-forwards a finite animation to completion — the state a user comes to rest on — and cancels an infinite one to its first frame. `pin-animations` does it in CSS, pinning everything at frame one, so a fade-in is recorded at the moment it is invisible. Collection uses the CSS one because there is no screenshot there to hold. Neither writes `animation: none`, which would drop whatever layout the keyframes contribute. And because a transform caught in flight is a computed style value, the page is held still *before the subject is read*, not only before it is painted, with the recipe's digest in the key so a diff against an unstabilized baseline names the recipe as its cause ([`stabilization.md`](stabilization.md)). **What still gets through:** JS-driven animation, which no CSS applies to, and animated GIFs. |
| **Late fonts and images, network latency** | **construction** | The cheapest answer is to not be waiting. A font that has not loaded cannot change which rules match or what they declare, and neither can an image that has not decoded — so the structure-and-style recipe is **empty**, and the tier that answers most subjects never waits for either. The wait is a cost of the tiers that paint, and it is skipped again there whenever the document is byte-identical to the one the baseline was painted from. Where a page does have to settle, the driver watches the wire rather than polling `document.images` — a poll misses anything appended while it is running and has no entry for a `background-image` at all, while on the wire the driver tracks the images, fonts and media requested and not answered ([`stabilization.md`](stabilization.md)). A page that never stops fetching is reported, not failed. |
| **A framework still committing** | **nothing**, and readable | The wire settling is not the application finishing: a page whose every request has answered can be three commits from its final state, and a subject read in between is a real difference nobody made. Repeated screenshots can establish agreement but cannot name what is still working. `@variance-authority/react` queries React instead: `awaitQuiet` returns the components still committing *by name*. **Absorbed by nothing** — the tap must be installed before `react-dom` loads, which a collector arriving at somebody else's page cannot guarantee, so it is an export you call rather than a wait the run performs ([`stabilization.md`](stabilization.md#the-framework-which-reports-when-it-has-finished)). |
| **A Suspense boundary that has not resolved** | **construction**, and **refused** | A subject read mid-arrival records a skeleton on a slow machine and its content on a fast one, with every band agreeing and both passes consistent — invisible to every other mechanism here, and to `storyRendered` and `readySelector` besides, because a component that suspends renders no markup to hang a marker on. Every collector waits on the boundary's own `memoizedState` before it reads, two clean readings deep so a waterfall cannot slip through the gap. A boundary still open at the timeout is **refused by name** rather than captured — the one escape hatch is declaring the subject a loading-state capture, which is then checked in the other direction too. |
| **Content an effect sets after loading** | **nothing**, and silent | An effect that imports a chunk, fetches data or starts a timer and then calls `setState` leaves React with nothing pending, and the run waits for no script or `fetch` response, so the subject is read with its placeholder and nothing is reported. Whether the content makes it in depends on whether the work beats the run's own waits, which is how busy the machine is. An `import()` or a `fetch()` still in flight is on the wire, and not naming it is ours to fix; a timer is not, and nothing names the render it leads to. Putting the work in a promise the component above a `<Suspense>` boundary holds, read with `use()` under it, puts it in the row above, and a `ready` marker covers work that cannot reach a boundary ([content that loads late](late-content.md)). |
| **An asset whose bytes changed behind its URL** | **asset hashing** | A re-exported logo behind an unchanged URL is a change that no markup and no computed style can see. Where your bundler content-addresses, it already fixed this and there is nothing to pay: `logo.4f2a91.svg` **is** the identity, that string is in the markup the capture already hashes, and reading the bytes would record the same fact a second time — `hashAssets: false` is the right setting and costs you nothing. It is on by default because not every URL is built that way: a file served from `public/`, a CDN path, a font behind a stable name. For those the driver hashes the response, being the only party that sees the bytes, narrowed to the URLs the subject's own subtree references, and writes the digest into the **document** as well as the capture — the capture alone is not enough, because `settle` reads the document and would skip the render ([`stabilization.md`](stabilization.md#the-document-includes-them-too-which-is-what-the-render-skip-reads)). |
| **Animated GIFs** | **construction** | No CSS applies to a GIF, so `pin-animations` leaves a spinner spinning. The response is truncated to its first image block on the wire, before the browser decodes it — which needs no canvas and so has no cross-origin case, and returns the author's own bytes rather than a re-encode. |
| **Random seeds, unsorted data** | **nothing**, and reported | Absorbed by nothing — this is a real change and the fixture is the bug. What it does not arrive as is a component regression: a changed subject is read twice, and one that disagrees with itself is `unstable`, named with the component and the band. The run also reports whether *anything in it* explains the difference, and lists the subjects where the same component with the same props held ([`composition.md`](composition.md)). See [below](#what-still-gets-through-and-how-it-is-found). |
| **Cross-origin stylesheets, third-party iframes** | **nothing** | A sheet we cannot read fingerprints as `unreadable` and compares equal, so a change inside one is invisible. This remains a known blind spot. |
| **Reindented JSX inside a block** | **nothing** | Renders identically and changes our hash. Ours to fix; a pixel differ gets this one right. |

**Five** rows are absorbed by nothing, and they are the honest half of the table.

## What still gets through, and how it is found

Prevention is the base layer and it is on by default
([`stabilization.md`](stabilization.md)). What survives it is a residue, and a
residue is worth naming, not tolerating.

A run that calls a subject `changed` is claiming something about a component, and
there are exactly three ways for that claim to be wrong:

- An earlier subject left state behind.
- The page does not render the same thing twice.
- Somebody really did edit something.

All three arrive identically — *the pixels moved* — and they need three
different people to do three different things.

So a changed subject is collected a second time, and there are two second passes,
each varying exactly one thing:

| | world | time | answers | reported as |
|---|---|---|---|---|
| **`again`** | held | advanced | does this subject drift on its own? | `unstable` |
| **`alone`** | rebuilt | same | did some *other* subject change this one? | `order-dependent` |

Neither is a retry: both outcomes of both are reported, and neither clears
anything. `again` runs first, and when it finds something `alone` does not run —
its whole inference is *the clean reading differs from the shared one, therefore
the world changed it*, which is only evidence if two readings of one world would
have agreed. Run in the other order, a page with a clock in it produces a
confident sentence about suite pollution and sends somebody to bisect a run
order that has nothing to do with it. [`instruments.md`](instruments.md) puts
the two readings beside the other evidence instruments.

**What it names.** Not "this subject is flaky" — that is a page to read. The two
readings are two documents, and a document includes its component hashes, so the
answer is a component and a band:

```
[unstable] story:checkout--summary: … differ: Clock (content)
```

`content` is data, `geometry` is layout that has not settled, `token` is a style
still being applied. That is the difference between a day and ten minutes, and it
is what a fix can be aimed at.

**What it costs.** One collection, and never a paint: two documents with equal
digests cannot paint differently, so the comparison is a digest comparison. It
runs only on subjects the run already called `changed`, inside the same
`alone.limit` budget, so a green run pays nothing.

**`accept` refuses an unstable subject**, for the reason it refuses order
dependence. The image on disk is one of two readings, chosen by a race, and
promoting it makes the coin flip the thing every later run is measured against.

### Nothing in this run explains it

Reading a subject twice answers *did it drift on its own*. It does not answer
*should it have changed at all*, and that second question is answerable from
evidence the run already has. Every component the run found to have changed is
walked down a ladder — an edited file, an updated token, an edited caller, a
contradiction elsewhere in the suite — and stops at the first rung that applies
([`composition.md`](composition.md#why-a-component-moved)). The last rung is
**unexplained**, and it is the one worth having:

```
unexplained (1) — no edited file, updated token, edited caller or contradiction in this
  run accounts for these; 1 in subjects already proven unstable

ds/chip--group · Chip (content)
  no file, token or ancestor explains it, and the same component with the same props
    held in 4 other place(s) in this run
  [flake] the subject also failed to read the same way twice in this run, so both
    halves of the sentence are present
  held in 4 other place(s): page/all, page/active, page/completed, page/one
```

**Two names, and they are not two confidence levels in one claim.** `flake` is
an unexplained difference in a subject that *also* failed to read the same way
twice — both halves of the sentence, established by two different instruments,
in one run. `suspect` is an unexplained difference in a subject nobody has read
twice; it is a shortlist entry and the report says so in those words.

Both are statements about a subject. Where the two readings include component
holdings, [`partingOf`](parting.md) makes the same accusation about a
**boundary**: the component whose props, contexts and hook cells were all read,
all agreed, and whose output changed anyway. That is the narrower claim, and it
is available only to a run that recorded what the components were holding —
which is why an unread boundary is a slice of its own, not a quiet pass.
Narrower again is a *region* of that component's source, which neither reading
can see and which is answered [from what the run
executed](#which-part-of-the-module-they-took-differently).

**The `held` list is what makes any of it evidence.** Those are the subjects
where the same component, with the same props, did not change — the stable states
to refer to, and the suite supplies them for free, because they are the other
sites of the same rendering. An empty `held` list *weakens* a finding rather
than strengthening it, which is why it is a list and not a flag.

The whole ladder costs no collection, no browser and no image: it is a fold over
digests the run already produced. What it needs is [`--since`](selecting.md),
because the top two answers — an edited file and a changed token — need a
change set, and a run given none prints that beside every unexplained difference
instead of accusing anybody.

### Which part of the module they took differently

The ladder narrows a difference to a component, and where the two readings
include holdings [`partingOf`](parting.md) narrows it to a boundary. Neither
shows *where inside it*, and for the flake that only appears once a handler has
run, the region is the fix.

Neither reading can, because neither was inside the module while it ran. The
execution journal was. A preview built with `testSelectionProbes()` records which
regions of which modules each subject crossed while it was painted. Two subjects
that render one module and cover different regions of it have **parted**, and a
parting is a place:

```bash
variance journeys
```

```
app/src/components/CartCard.tsx  3 observers
  parted     function CartCard/onClick  51-58
    entered  story:cart-card--removing
    missed   story:cart-card--item, story:cart-card--verbose
  unentered  branch CartCard/empty  62-64

pool: 3 observations the journal recorded whole, out of 3 subjects the report names

note: recorded at 4f2a1c9d0b73
```

The pool per module is whoever covered a region **with source of its own**,
which is not whoever loaded the file — a module root is crossed on import, so
every subject in a bundle crosses every module in it, and counting those would
report one pool of everybody for every module in the app.

**Nothing here is a verdict.** It exits `0` whatever it finds, because every
suite with two stories per component has partings; a parting is where to look
once something else has already reported a change.

**The pool is most of the finding.** The journal accumulates across runs, so
read whole it answers about the record, not about this run: a story
deleted two commits ago is still a party to every parting it was recorded in. So
the pool is the subjects the report names, `--all` reads the whole record on
purpose, and a checkout with no report to read gets the record *with the
sentence saying that is what it got* — a pool nobody chose must never print as
one somebody did. Three other ways a pool is not what it looks like are each
named, not left to be inferred:

| What happened | Why it is not silence |
|---|---|
| An observation was recorded incomplete | Dropped from the pool rather than counted as having missed — a recording that stopped early proves no absence — and counted in a note, because a pool of two that should have been three reads as agreement |
| The journal has no row for a subject the report names | The last recording did not paint it, or it did not exist then. Every finding is silent about it for that reason and no other |
| Fewer than two observations survive | A parting is a disagreement between two observers of one module, so a pool that cannot supply two has not found nothing — it has not been able to look |

**`unentered` is the weaker sibling finding**: regions with source of their own
that *no* observer in the pool covered. Not "these two renders disagree" but
"this run never went here at all", which is the same absence
[`selecting.md`](selecting.md#a-branch-no-run-has-taken) cannot select on — and
naming where it is does not close it.

### Stability is required inside the boundary, not outside it

A subject that declared what it asserts on has already answered for changes
outside it. A route declared `layout` ([`ignores.md`](ignores.md),
[`compare-visual-review.md`](compare-visual-review.md)) has said in the config that it does not assert
on what the page is painted with — so a clock ticking inside it is a fact about
the page rather than a defect in it:

```
not asserted on: 1 subject(s) read differently between two readings,
  entirely in bands their declared level does not assert on. Working as declared, and
  listed because a declaration nobody re-reads is how a suite stops watching something:
    route/home — content, absorbed by `routes` (asserts on layout)
```

That line is not a finding. It does not gate, `accept` does not refuse it, and no
agent is told to go fix it. The alternative was a check that made **every**
route-level test red for exactly the change its level was written to ignore.

It is still counted and still names the rule, which is the same rule `ignored`
follows for pixels — one level up and about *kinds* and not *places*. A
declaration nobody re-reads is how a suite quietly stops watching something, and
the rule's name is what makes that auditable a year later.

The decision uses `absorbsEntirely`, the same predicate the verdict uses, so the
two cannot drift: **entirely**, so a subject where any changed band *is* asserted on
is reported in full, including the bands that would have been absorbed. `strict`
absorbs nothing and is how the exception inside a relaxed group is spelled.

### Sweep for instability

Ordinary runs take a second reading for subjects already called `changed`.
`variance run --flakes` also asks when the first reading agrees with its
baseline. A disagreement between the two readings exits `1` if the subject
asserts on what moved, even when the initial verdict is `unchanged`. The
sweep adds one collection per subject that reached a verdict, so it fits a
nightly job.

A sweep requires second readings to be enabled. With second readings disabled,
the command reports a configuration error before collecting.
[Sweep options](cli-reference.md#detect-instability-with-run---flakes)

On GitHub Actions the sweep is one step of
[`Variance-Authority/action`](https://github.com/Variance-Authority/action) on a
`schedule`, after the setup [the whole job](placement.md#the-whole-job) gives
the pull-request run. It restores the baselines the host carries, reads every
subject twice, and uploads the report as one HTML page; the check is red when a
subject read differently twice:

```yaml
on:
  schedule:
    - cron: '17 3 * * *'

permissions:
  contents: read

jobs:
  sweep:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v7
      - run: npm ci
      - uses: Variance-Authority/action@v1
        with:
          config: variance.config.json
          flakes: 'true'
          comment: 'false'
          report-page: 'true'
```

**The sweep reads in plan order.** The shortlist an unexplained difference
produces is sorted by how much control the suite has over each entry, and
nothing points the sweep at it. A subject with four held siblings and a subject
with none get the same second reading in the order the plan emitted them.

**Two readings is a floor, not a ceiling.** A subject that reads differently one
time in fifty passes this forty-nine runs out of fifty, and an absent finding
means *this run's two readings agreed* — never *this subject is stable*. The
report says so in those words. The second instrument is
[recurrence over a window](#has-this-happened-before), which needs a record and
so a service. The third is the suite itself, at this one commit: the same
component with the same props, held in subjects that did not change
([`composition.md`](composition.md)), which needs no record and no second run
because the control group was already collected. Raster-level nondeterminism is
invisible to all three for the same reason the first is cheap — it does not change
a document digest.

### Has this happened before?

The question two readings cannot answer, and the one that decides who fixes it.
*Unstable in 6 of 20* reads as a bad fixture. If the last nine sweeps that
examined the subject were clean, check whether a fix already landed.

A run records what it observed when a [history service](history.md) is
configured, then queries the record for every subject it just called unstable.
The answer travels in the report, so the summary, the pull-request comment and
an agent all see the same explanation.

```
UNSTABLE: 1 subject(s) read twice in a row, nothing changed between, …
    story:checkout--summary — Clock (content)
      Instability was recorded in 6 run(s). Read differently in 50% of the 12 sweep(s) with recorded outcomes
      — recurring, with no later sweep of this subject to check whether it stopped
```

The rate counts sweeps with a recorded outcome for this subject. An ordinary run reads
it twice only after the comparison called it `changed`. A `variance run
--flakes` sweep can also leave the subject unread when a filter excludes it or
the first capture fails. Those runs contribute no examination of this subject.
Older history may have recorded the sweep without its subject list or its
outcomes. If the window contains no recorded outcome for this subject, the
rate is absent.

Recency counts clean workflow sweeps for the same subject since the last
disagreement. A later clean examination in a workflow that already disagreed in a sweep
does not extend the clean streak.

**Silence from the record is printed as silence.** A subject with no history
entry prints *No history record: recurrence unknown* — because the reader most
wants it to be a first occurrence, and nothing in a single run supports that.

What it takes to have one: a `history` block in the config pointing at a service
you run, and a run that can name itself — `--run` and `--commit`, or the pair
the CI you are already inside exports. Without an identity nothing is recorded
and the run prints that, because a history that quietly stops growing is worse
than none.

### The class of defect a second reading finds

The instability it catches need not be in the page. It can be in the observer,
and that is the case no assertion about a verdict can find — because the verdict
stays right.

Left alone, browser attribute materialization makes the same element serialize in
a different order after it has been read once. The observer materializes those
attributes before it stamps [provenance](attribution.md), so two readings of one stable subject
produce one document digest. A disagreement is reported as instability even when
the pixels and verdict still agree.

That protects render reuse as well as correctness. `settle` skips a render only
when the document digest repeatably describes the same subject, so
observer-induced digest drift cannot silently disable the cheap tier for later
runs.

### No two are alike, so the answer is a place

The word invites a class response: retry it three times, quarantine the name,
widen the threshold until it stops. Each of those treats *flaky* as a property
the test has. It is not. It is one specific thing that happened once — a clock,
a sheet that escaped its story, an effect that ran twice, a fixture that
shuffles — and the next one is a different specific thing. A retry budget tuned
to the last one absorbs the next one in silence, which is how a suite ends up
with a pass rate nobody believes.

So nothing here classifies. Every instrument narrows, and each row names a
smaller place than the one above it:

| Narrowed to | Named by | What it asks of you |
|---|---|---|
| **a component and a band** — `Clock (content)` | the second reading, above | nothing: it runs on subjects the run already called `changed` |
| **a boundary** — the component whose props, contexts and hook cells were all read, all agreed, and whose output changed anyway | [`partingOf`](parting.md) | a run that recorded what the components were holding |
| **an input** — an ancestor's `color`, a context, a hook cell, or nothing readable at all | the [divergence](composition.md)'s parting lines ([`composition.md`](composition.md)) | two renderings of one input inside one run, which the suite is usually already producing |
| **an Act** — the step at which two executions of one [journey](journeys.md) stopped agreeing | scenario execution divergence ([`scenarios.md`](scenarios.md)) | a recorded scenario. It writes no verdict and no baseline; it is evidence to read |
| **an element** — the query the test issued, what it resolved to, and the component that rendered it | [Eyes](eyes.md) | installing it beside the React Testing Library or Playwright the suite already has |
| **a region of source** — the lines some observers of a module covered and others did not | the [journey](journeys.md) each subject recorded | a build with the probes installed, and `variance journeys` over what they recorded |

Read down until something names a thing you can change, then stop. These are not
confidence levels on one claim; they are different claims, each from an
instrument the row above it does not have. *`Price` renders two ways from one
props digest* states a contradiction and leaves you to go find it. *Three
subjects mount `CartCard`, one of them clicked Remove, and this `onClick` body is
a region the other two have never been inside* names the region — and nothing
static shows it, because it is the same file, the same import graph and the same
props.

After that the fix is ordinary: inject the clock, scope the sheet, seed the
fixture. The finding does not come back, because nothing is producing it any
more. A retry deletes the report of a cause; a location deletes the cause.

## Test order and shared state

The other half of flakiness is in shared suite state: subject B fails only when
subject A ran first. Rebuilding the environment between subjects can prevent the
symptom, but it also removes the evidence that identifies the leak and adds the
same setup cost to every subject.

`@variance-authority/session` keeps the shared session and records its state
around each subject. It derives what each subject *read* from its own capture,
so pollution becomes a read-write conflict with a named writer:

```
[confirmed] story:card
  cause:    story:toolbar (rendered by Button, Toolbar)
  via:      sheet:<style:0>
  evidence: re-running `story:card` in the same session produced a different
            render hash with no code change; `story:toolbar` wrote
            `sheet:<style:0>`, which this subject matched via `.card`
  fix:      make `story:toolbar` clean up `sheet:<style:0>`, or scope it so it
            cannot reach `story:card`
```

Measured at **3–4× faster** than rinsing, with the probe costing **~2%** of
session time. The [session cost measurement](../packages/session/src/cost.measure.ts)
re-measures it on every run and asserts only that it is materially cheaper,
because the multiple varies with the machine and a tight bound would fail on a
loaded CI box.

**A `variance run` does not do that.** It calls the adopter's collector once per
subject, and the mount a probe would bracket happens inside that call, in a world
the collector owns. What a run does instead is cheaper and more general:

> **A subject whose change is gone when it is collected alone was changed by the
> session, not by an edit.**

Only subjects that changed are re-collected, so a green run pays nothing; the
shared render is already cached, so a red one pays a single render per subject,
capped by `alone.limit`. The result is reported as `order-dependent` rather than
`changed`, and **`accept` refuses it** — promoting it would make the leak the
baseline, and the subject would compare clean for as long as the leak survived.
The clean world is the collector's to build, like the shared one: a fourth method
on [the contract](surface.md#6-writing-a-surface-for-a-host-that-has-none), optional because a
collector handed somebody else's live page has no world of its own to rebuild.
Holding one page open across a run is not that case — a preview can be opened
twice — and both shipped collectors build the second world from the same recipe
as the first, on the same server, so nothing but isolation differs.

This catches the case the probe's own confirmation tier cannot. `verify()`
re-runs a subject **in the same session**: it varies time and holds the world
fixed, so a leak that happens *every* time never changes the hash and reports as
nothing. That deterministic kind is the one that becomes a false regression
and not a flake.

**A unit suite has the same leak, one level down.** A function that runs when
its module is imported — a client built at the top level, a registry filled by
a decorator, a clock read into a constant — did its work before the first test
of every file that imported it, and whether that work was already done when a
given test looked depends on which file loaded the module first. The Vitest
and Jest seams take a snapshot of every counter before each file's first test,
and a region already covered by then is recorded as **loaded** by that file:
`loadedBy` on the block in the coverage snapshot names the files, and
[`mode: 'entries'`](../packages/sense/README.md#instrument-one-module) records
that and nothing finer, for a suite that needs the signal at the price of one
probe per function.

`variance coverage --at-load` lists that work from the record: each call,
construction and `extends` a module ran as it loaded, its file and line, and how
many test files ran it before their first test. A use marked `maybe` stands in
an expression that can pass it over, and the record does not say whether it ran.
`variance coverage --module-state` lists the other half: each top-level variable
that a function writes, which the next test in the file reads as the last one
left it.

**For one unit test that fails on some runs, compare its runs.** The coverage
record keeps the runs of each test over the same code, and each attempt of a
test its runner retried where the runner landed its own run, not a record
landed from shards, which keeps the attempts' union, and `variance story --compare outcome` compares them
by the regions each run reached and the test line each was charged to, with
nothing recorded first. A test that failed and then passed on a retry is listed
by `variance ask retried-tests` with what told its passing runs from its throwing ones, its attempts among them. When that names nothing,
record the test's [story](test-stories.md) on each run: the functions and
branches it ran, in order. The order of async code is different on every run, so two stories
of one test always differ, and a different order is not the flake. `variance
story --compare outcome` lists only what is true of every run that passed and
of no run that threw — a branch, a line the code printed, or two steps in the
opposite order — and counts the rest.
[Comparing readings](test-stories.md#compare-readings-of-one-test) explains it,
and a test that passes alone and fails in its file is compared the same way,
with the two setups as labels.

**A run identifies the affected component, not the writer of an order leak.** A
probe sees stylesheets, custom properties, attributes and stray body nodes; the
couplings that bite live in module scope — a singleton store, a cached client, a
mocked clock — and touch no DOM at all. With no runtime stack connecting the
mutation to its writer, the outcome resolves to a node, a component and source
[attribution](attribution.md). Locating the writer requires bisection over run order.

## Freeze what the run does not set

A clock, a random seed, a locale, a file on disk, a version string. The subject
reads something no test set, two runs read it differently, and both readings are
correct. Where the test can get at the value, set it, and the difference
stops being produced. Where it cannot — a timestamp the server stamps, a build
id baked into the bundle — [masking](ignores.md) is what remains.

**Freezing a clock is not stopping the timers.** A component that renders
`new Date()` needs the first. A component that also waits on a timer — a toast
that dismisses itself, a carousel that advances, a debounce before the first
paint — never resolves if you take the second, and what you record is the state
before the timer it was waiting for. Vitest and Jest fake both by default, so ask
for the clock alone unless you want the timers too.

**Playwright** fixes `Date` and keeps the timers running, though with timers and frames of its own, so a frame's timestamp no longer matches `document.timeline`:

```ts
await page.clock.setFixedTime(new Date('2024-01-01T00:00:00Z'));
```

`clock.install()` followed by `clock.pauseAt()` is the other call, for a component
whose timers read `Date.now()` and misbehave when it does not advance. Either call
has to run before `page.goto()`: they patch the page's clock, and a script that
read the time while the page was loading has already read the real one. The
route and Storybook collectors fix `Date` for you before every page loads, and
so does the `variance` fixture before your test runs. They fix `Date` alone,
with an init script, and install no Playwright clock, so a `page.clock` call of
your own replaces theirs; [stabilization](stabilization.md#hover-focus-motion-and-the-clock) says
how to choose the instant or leave the clock running.

**Vitest** fakes `Date` as one of the timers, so name what you want faked:

```ts
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2024-01-01T00:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});
```

**Jest** inverts the list — everything fakeable is faked unless you exclude it:

```ts
const TIMERS = [
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'setImmediate', 'clearImmediate', 'requestAnimationFrame',
  'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback',
  'queueMicrotask', 'nextTick', 'performance', 'hrtime',
];

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2024-01-01T00:00:00Z'), doNotFake: TIMERS });
});
```

**Storybook** has no equivalent, and there is nothing to install. The preview is a
page you own, so freeze the clock in a module of its own:

```ts
// .storybook/frozen-clock.ts
const at = Date.parse('2024-01-01T00:00:00Z');
const Real = Date;

globalThis.Date = new Proxy(Real, {
  construct: (target, args) => Reflect.construct(target, args.length === 0 ? [at] : args),
  apply: () => new Real(at).toString(),
  get: (target, key, self) => (key === 'now' ? () => at : Reflect.get(target, key, self)),
}) as DateConstructor;
```

and make it the first import in `.storybook/preview.ts`:

```ts
import './frozen-clock';
```

Its own module, and first, because imports are hoisted: the same assignment
written at the top of `preview.ts` still runs after everything `preview.ts`
imports. A module that reads the clock while it is being imported has already
read it, and that is the value a memoized default or a module-level constant
keeps for the rest of the run.

A proxy rather than a `Date` subclass, because the subclass covers less than it
looks: `Date()` called without `new` returns a string, and a class constructor
throws.

Whichever you use, pick an instant and keep it. A frozen clock that changes when
somebody edits the setup file re-dates every baseline at once.

### The rest of the family

A clock is the one everybody hits, and the others take the same fix: find where
the value comes in, and set it.

**A random seed.** Seed the generator your fixture already uses — `faker.seed(1)`
and its equivalents exist for this. Where the code calls `Math.random`
directly, replace it for the run, because that call has no seed to set:

```ts
let state = 1;

Math.random = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
```

Every operation there is a 32-bit one. The textbook `(state * a + c) % m` is the
shorter thing to write and the wrong one to paste: the multiply leaves
`Number.MAX_SAFE_INTEGER` behind, so the arithmetic silently stops being the
generator it looks like.

Seeding is not tidying up after the fixture. An unsorted collection that renders
in a different order on every run is a defect in the fixture, and a seed makes it
reproducible rather than correct.

**A timezone and a locale.** These change layout through `Intl`, so a date
formatted in `en-GB` at `Europe/London` is a different string and a different
width from the same date in `en-US` at `America/Los_Angeles`. In a browser they
are context options, and setting them is the whole fix. The pages the route and
Storybook collectors read and the pages the renderer paints are pinned to `UTC`
and `en-US` rather than the host's; when your subjects are written for another
region, declare `timezoneId` and `locale` in `variance.config.json` and both
sides pin those. The page the `variance` Playwright fixture hands your test opens
in `UTC` when your Playwright config sets no `timezoneId`, and Playwright Test
already opens it in `en-US`. A browser your tests open themselves, and a page
you pass to `createVariance`, are yours to pin:

```ts
// playwright.config.ts
use: { locale: 'en-US', timezoneId: 'UTC' }
```

In Node, set it in the environment rather than in a setup file:

```bash
TZ=UTC LANG=en_US.UTF-8 vitest run
```

`process.env.TZ` does take effect mid-process on current Node, so a setup file
looks like it works — and it does, for every date formatted after it runs. What
it cannot change is a module that already resolved a formatter or read the timezone
into a constant while it was being imported, which is the same import-time
problem the Storybook recipe above has, one layer down.

**A file on disk, or a version string.** If the test reads it, it is a fixture
and it belongs in the repository beside the test. If the *subject* reads it —
bytes behind a stable URL, a build id compiled into the bundle — you cannot
freeze it from the test. Masking the element is the answer, and
[`ignores.md`](ignores.md) is where that rule is written down.

**A browser or OS version.** Not this list. You do not freeze those, you declare
them: they are in the renderer identity used to look up a baseline. When a
resolved baseline and candidate have different identities, the comparison names
the fields that differ. The [table above](#the-causes-and-who-deals-with-each)
has the rest.

This changes the `Dates, clocks, dynamic content` row
[above](#the-causes-and-who-deals-with-each) from **policy** to **construction**,
for your suite rather than for everybody's.

## Reset what the run does own

The other half is state your own code keeps: a counter, a cache, a lazily built
client, a memoized value. A module-level binding outlives the test that changed
it, so the suite passes in the order you wrote it and fails in another one — and
the failure names the test that *read* the state rather than the one that wrote
it.

`vi.resetModules()` between tests prevents the symptom and costs you the
evidence, which is the trade [above](#test-order-and-shared-state) rejects; it
also re-imports the graph, so a singleton two modules were sharing becomes two
objects. Touching a module's internals from a test file is cheaper, but it makes
the test depend on something the module never promised: the name of a variable,
which is free to change under a refactor that kept every behaviour. Exporting a
`reset()` from each module keeps that promise honest and hands the problem to
the setup file, which now has to import every module that has one — and to be
updated by whoever adds the next.

So let the module that owns the state define how to reset it, and the runner
decide when:

```ts
import { registerResetHandler } from '@variance-authority/ioc/reset';

let counter = 0;

registerResetHandler(() => {
  counter = 0;
});
```

```ts
// the first entry in setupFiles
import { afterEach, beforeEach } from 'vitest';
import { configureResetHandler } from '@variance-authority/ioc/reset/setup';

configureResetHandler(beforeEach, afterEach);
```

`beforeEach` and not `afterEach`. A failing test does run its `afterEach` — that
is the hook's contract — but resetting on the way in rather than on the way out
buys two things. The state a failure left behind is still there when the reporter
reads it, instead of being erased by the cleanup that ran between the failure and
the report. And a reset on entry does not depend on the previous test having
finished: a worker that died on an unhandled rejection, or a run somebody stopped,
skips its teardown and leaves the next file to inherit whatever was set.

Until a setup installs that driver, `registerResetHandler` does not enrol the
handler and nothing ever calls it, so the call ships in production untouched. It
keeps a count, and the first handler it had to turn away, only so the error below
can name it. The gate is whether a driver exists and deliberately not whether
this is a production build: a static Storybook build **is** a production build,
and it is exactly where a collector runs a suite. A setup that arrives after a module has already registered is
refused by name rather than ignored, because a suite that quietly does not reset
is the defect this removes. [`@variance-authority/ioc`](https://variance-authority.dev/reference/packages/ioc)
covers both.

A handler per variable is a lot of handlers in a codebase that never wrote one.
[The isolator](isolation.md) writes them at build time instead, so each test
starts on its own copy of the state its modules hold.

What this does not cover is a memoized value inside a package you do not author.
There is nowhere to put a handler, and the answer stays observation rather than
cleanup: a changed subject is read twice, and the component and band that
changed are named.

## Which of the two it is

Both recipes above need you to know which half you are in, and one run cannot
tell you.

**Read the subject twice.** For a visual subject this already happens — `again`
and `alone` are [above](#what-still-gets-through-and-how-it-is-found), and they
run by default. For an ordinary test, Playwright's `--repeat-each=2`
runs it twice whatever the first result was. Vitest counts the other way and
offers no flag: `repeats` is a test option, and it means *additional* runs, so
`it('x', { repeats: 1 }, ...)` also executes twice. Jest has no equivalent, and
running the file twice answers the same question. A test that disagrees with itself
inside one order is reading something nothing set.

**Run the file in another order.** A test that passes under repetition and breaks
when their neighbours move is reading state a neighbour wrote. Shuffling *within*
a file is the resolution that matters, because that is where the reads and writes
share a module instance:

```bash
vitest --sequence.shuffle.tests --sequence.seed=1234
jest --randomize --seed=1234
```

Pass the seed rather than letting the runner pick one. A shuffle without a
recorded seed finds a failure nobody can reproduce, and the order that broke it
is gone the moment the process exits. Both runners accept a seed back, and both
report the one they used — Jest prints it under `--randomize`, which is the same
thing as `--showSeed`.

Jest's `--randomize` needs the default `jest-circus` runner, and shuffles within
each `describe` block rather than across the file.

## How many repeats show that a fix works

A test that fails 1 run in 20 passes the other 19 with nothing fixed, so one
green run after a fix does not show that the fix works. How many green runs you
need depends on how often the test failed.

**Count before the fix.** [Repeat the test](#which-of-the-two-it-is) under the
conditions that made it fail: the same files beside it, the same order, the same
number of workers, the same machine or load, and retries off. Go on until several
runs have failed: the more failures you count, the closer the rate is. If none
fails in 60 runs, stop and look for a condition that differs, unless the test
failed less than 1 run in 20 where you saw it fail. If the fix is already in,
undo it to count.

**Repeat after the fix**, under the same conditions. Divide the runs you counted
by the failures and multiply by three:

| It fails | Repeat it |
|---|---|
| 1 run in 2 | 6 times |
| 1 run in 10 | 30 times |
| 1 run in 50 | 150 times |

A test that really fails that often passes all of those repeats less than 1 time
in 20, when one run does not affect the next. Start each run from a clean state,
and if the failures came close together, spread the repeats over time.

If one of the repeats fails, the test has another cause, or what you changed was
not the cause.

Skipping the test is not a fix. The cause is still in the code, and nothing
checks that behaviour any more.

## Recurring diff fingerprints

[Variance Authority](README.md) treats an unstable hash as a finding with a cause, not noise
to suppress. Diff-shape grouping can correlate recurring observations, but it
does not license automatic acceptance: the same suppression can hide a later
regression in the same region. [The product comparison](compare-visual-review.md) covers
the different acceptance trade-offs.

[`mask-fingerprint`](https://github.com/argos-ci/mask-fingerprint) derives a key
by dilating the mask of differing pixels, cropping it to its bounding box,
reducing it to a density grid and hashing the result. Variance Authority uses
that method for shape-scoped ignore rules: tolerant equality in pixel space,
not approximate similarity. The derived key groups observations without
deciding whether they are acceptable.

That is the same derivation as
[differencing two renders that vary in one prop](composition.md) to learn what
that prop controls, and the same as deriving a component's `wiring` from the
fiber to separate two byte-identical documents. What each
derivation *can* license is decided by its substrate, not by its cleverness: a
fingerprint is derived from pixels, so it is a key in pixel space — change the
viewport and it is a different key for the same defect, move the component down
the page and it is a different key, and two unrelated components whose diffs are
the same blob are one key. Our recurrence key is derived from a component and a
band, so it survives all three and names a `file:line`. Neither is recoverable
from the other, and the direction matters: **you cannot get from the shape of the
pixels that moved back to the component that moved them.**

The two instruments differ in what they need and in what they can show. Counting
fingerprints needs a *window* — several runs, and a store to keep them in — and
answers with a probability. Reading the subject twice needs one run and answers
with a component and a band, because the evidence is two documents. An ordinary
run takes that second reading for a subject called `changed`. A
[sweep](#sweep-for-instability) also asks when the first reading agrees with
its baseline. The first several occurrences a fingerprint counts can each cost
a red build.

We run **both halves**, and the difference from their design is in the last step
only. We count occurrences over a window, keyed on the
component and band that changed rather than on a diff fingerprint, and we report
the count — [we do not act on it](#has-this-happened-before). Nothing is
auto-ignored at any threshold: the count tells a reader whether to expect a long
afternoon or a fix that already landed, and the suppression decision stays a
declaration somebody writes down ([`ignores.md`](ignores.md)).

**A third axis: the rest of the suite at the same commit.**
Both instruments above are longitudinal — the same subject, read again or looked
up in a window. A visual-regression suite is also a set of examples built from
shared components, so the same component with the same props is usually
rendering somewhere else *right now*, and whether it changed there is a control
the run can read for free ([`composition.md`](composition.md)). That is where
*no related change* stops being an assumption: an unexplained difference beside
four places the component held is a different claim from an unexplained difference
with nothing to compare against, and the report distinguishes them instead of
calling both flaky. What it does **not** do is decide — an unexplained difference
is still not a flake until something has read the subject twice.

The honest cost of our bet: suspicion over-reports. A coupling can exist and
never bite, so the read-write pass alone produces findings that a confirmation
run then clears — and a project that never calls `verify()` gets suspicion only.
Every finding has a `confidence` field for exactly this reason.

## What none of this establishes

Every instability probe we have run **simulates** its cause — a smoothing mode
instead of a different GPU driver, a second browser context instead of a second
runner — because varying the machine is not available from inside a test. Except
where a row says otherwise, every number comes from one Mac and one
Chromium, which bounds what they prove.

---

**Further.** [`instruments.md`](instruments.md) — the whole set, including the
flake instruments as one table of what each varies and what each holds.

**Sources.** [Argos: stabilize screenshots](https://argos-ci.com/blog/screenshot-stabilization) ·
[Argos: flaky test detection](https://argos-ci.com/docs/learn/reliability-and-flakiness/flaky-test-detection.md) ·
[`better-tests.md`](better-tests.md) for how reuse, diagnosis, and selection fit
together
