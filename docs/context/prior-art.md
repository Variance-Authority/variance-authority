# Prior art — who else measured this

Every position on the product pages is a claim about the world, and for most of
them somebody has already run the experiment. This file is the map: work that
shares a field with this one, what it found, and which of our claims it
supports, contradicts, or leaves standing.

It holds **no measurements of ours**. A number here belongs to the work beside
it and is a pointer to go and read, not evidence this project produced — which
is why it is not mixed with the journal, where a measurement arrives with the
command that made it ([README](README.md)).

Six fields touch this project, and only one of them is the one people assume.

| Field | Its question | Our page |
| --- | --- | --- |
| Test-to-code traceability | Which unit is this test *about*? | [`composition.md`](../composition.md) |
| Regression test selection | Which tests need to run for this change? | [`selecting.md`](../selecting.md), [`source.md`](../source.md) |
| Flake detection | Is this failure about the change? | [`flakiness.md`](../flakiness.md) |
| Fault localization | Which line caused it? | [`attribution.md`](../attribution.md) |
| Coverage adequacy | Is this suite good enough? | [`better-tests.md`](../better-tests.md), [`tests.md`](../tests.md), [`own-fewer-tests.md`](../own-fewer-tests.md) |
| Codebase orientation for agents | Where should an agent read first? | [`orientation.md`](../orientation.md) |

## Test-to-code traceability

**Van Rompaey & Demeyer (CSMR 2009)** is the origin. It put the candidate
signals side by side and measured them: naming convention and its
contains-variant, last call before assert, longest common subsequence,
Levenshtein distance, and static call graph. The finding that survived is that
naming has high precision and poor recall, and no single signal is adequate
alone.

**TCTracer** (White & Krinke, EMSE 2022; earlier at ICSE 2020) is that work
carried forward with two additions. It combines the signals into an ensemble —
and the ensemble beats every individual technique on every project — and it
makes method-level and class-level links **reinforce each other** rather than be
computed separately.

**SCOTCH+** (Qusef, Bavota, Oliveto, De Lucia, Binkley) replaces *last call
before assert* with a **dynamic backward slice from the assertion statements**.
It is the strictly better form of the same intuition, and it needs the stack
standing at each assertion, which the recording does not hold: a journey keeps
the places a case visited, not how it reached them
([ADR-0056](adr/0056-a-journey-is-the-places-visited.md)).
[Spec 0100](../specs/0100-a-case-ends-where-it-decides.md) proposes what the
recording can carry instead: the rarest region a case reaches, and the test
line that reached it.

**Ghafari et al. (SCAM 2015)** named the *focal method* — the method under
assertion — and that vocabulary is what the later corpora standardized on.
**Methods2Test** (Microsoft, MSR 2022) is the largest of them: mined JUnit test
methods paired with focal methods, with the mining heuristics published so their
errors are inspectable.

**What it means here.** The dragon rule ([`variations.md`](../variations.md),
ADR-0045, ADR-0046) is a naming-convention link — Van Rompaey's first signal,
applied to subject-and-parent instead of test-and-unit. That is deliberate and
it is also the entire extent of the idea in this codebase: nothing links an
assertion to the code it asserts on.

## Regression test selection

**Ekstazi** (Gligoric, Eloussi, Marinov, ISSTA 2015) is the reference dynamic
selector, and its result is the uncomfortable one. **File-level granularity
outperformed method-level in practice**, because tracking finer dependencies
costs more than the extra selection saves. Our selection output is test-file
paths and the runner executes every test inside a selected file; Ekstazi says
that is likely the right engineering answer rather than a limitation, and puts
the burden on a measurement to say otherwise. Our `loads` recipe records at
its grain without its smart checksums: a change to a comment or to whitespace
selects every test file that loaded the module, where Ekstazi's checksum
leaves debug information out and selects nothing.

**STARTS** (Legunsen, Shi, Marinov) is the static class-firewall counterpart,
evaluated head to head against Ekstazi, and found static selection competitive
with dynamic on real projects. **HyRTS** (Zhang, FSE 2018) mixes granularities
to take both.

Together they qualify [spec 0027](../specs/0027-a-test-is-selected-by-what-it-executed.md)'s
argument. *An import is not an execution* is true and the mocked-module case is
real, but "observation beats prediction" is an aggregate claim and the aggregate
has been measured by other people, who found the gap smaller than the argument
predicts.

**Google's TAP** (Memon et al., ICSE-SEIP 2017) is the industrial datapoint, and
its interesting move is not selection. It **schedules** by a cost/benefit model,
and it carries a per-target flakiness rate as a property of the test rather than
of the run — which is what [`history.md`](../history.md) does per subject.

### Safety, and the world it assumes

**Rothermel and Harrold** (*Analyzing Regression Test Selection Techniques*,
TSE 1996) set the terms selectors are still judged by: inclusiveness,
precision, efficiency and generality. A selector is **safe** when it keeps
every test whose outcome a change could alter, and safe only under assumptions
it states. **Legunsen et al.** (FSE 2016) ran static selection against Ekstazi
and found it unsafe on real projects, with reflection as the main cause; **Shi
et al.** (OOPSLA 2019) followed with reflection-aware static selection. A breach of the stated assumption is a **safety violation**.

**Livshits et al.** (*In Defense of Soundiness*, CACM 2015) gave the honest
alternative for analyses that cannot be sound: name the language features they
treat unsoundly instead of claiming soundness. **Reiter** (1978) named the
assumption underneath both: under the **closed world** what is not recorded is
false, under the open world it is unknown.

Static analysers that cannot be sound on an existing codebase accept what they
report once as a **baseline** and report only what departs from it: PHPStan's
`--generate-baseline`, Psalm's `--set-baseline`, detekt's baseline file.

**What it means here.**
[Spec 0105](../specs/0105-a-run-records-where-its-loads-drift-from-the-walk.md)
does not ask a suite which world it is in. A record's **drift** is the loads
its imports do not reach, and the mainline's record at a pull request's merge
base carries the baseline. The review reports where the shape changed against
it, the soundiness way, and a baseline explains every load its record holds.

### Dominators, and where a region begins

The node every path to another node has to pass through is its **dominator**.
Prosser named the relation for flow diagrams (1959), **Lowry and Medlock**
(*Object code optimization*, CACM 1969) gave the first algorithm, **Lengauer
and Tarjan** (TOPLAS 1979) the near-linear one, and **Cooper, Harvey and
Kennedy** (*A Simple, Fast Dominance Algorithm*, 2001) the iterative one.
Immediate dominators form a tree, so a dominator owns the subtree behind it.

The nearest use to ours is the heap. Eclipse MAT and Chrome DevTools build a
dominator tree over the object graph and report an object's **shallow size**
against its **retained size**: what it holds itself, and what would go with
it. A file's own lines against the region behind it is the same pair over an
import graph. Reading it with tests as entries, and checking it against what
the tests executed, is
[spec 0092](../specs/0092-a-choke-point-is-read-twice.md). STARTS' class
firewall walks the same graph to widen a selection; a dominator bounds how far
an edit inside its region can widen.

### Load cost: what a request brings in

**Joe Armstrong** named the shape in his interview in Peter Seibel's *Coders
at Work* (2009). You ask for a banana and get the gorilla holding it, and the
jungle with it. He meant objects that carry their environment with them, and a
module that imports its world does the same.

The browser tools measure the cost per file and stop there. The **Chrome
DevTools Coverage** panel reports the used and unused bytes of each script and
stylesheet. It records the page load and keeps recording through the
interactions that follow, until you stop it, so it holds initial and later
load as one sum. **Lighthouse**'s unused-JavaScript audit reads V8 coverage per
script and flags any script with more than 20 KiB unused. A standard Lighthouse
run measures the page load only. Neither names the import that brought a byte
in. The bundle readers, **webpack-bundle-analyzer**, **source-map-explorer** and
**Statoscope**, size what a build shipped, and Wix's **Import Cost** shows the
bundled size of a package beside the line that imports it. All of them measure
bytes shipped, not what a test or a session used.

The barrel is the measured case. **Marvin Hagemeister** (*The barrel file
debacle*, 2023) showed that loading cost grows with the number of modules a
re-export file pulls in, and that test runners, which don't tree-shake, pay the
most. **Atlassian** (*How We Achieved 75% Faster Builds by Removing Barrel
Files*, 2025) removed barrels from the Jira frontend. They report 75% fewer
build minutes per commit, and unit tests selected per change fell from about
1,600 to 200. Removing barrels sharpened selection as much as it saved loading.
**Next.js** answers it in the bundler: `optimizePackageImports` (Vercel, 2023)
rewrites an import through a barrel package to the modules it uses.

[Spec 0095](../specs/0095-an-import-spills-what-the-test-never-used.md)
attributes a test file's unused load to the import that owns it.
[Spec 0097](../specs/0097-a-consumer-pays-for-what-it-loads.md) reads it per
lazy import and per moment: what a test file or a page paid up front, and what
it paid later.

### Predictive test selection, and why it is not the model here

**Facebook's predictive test selection** (Machalica et al., ICSE-SEIP 2019)
learns from historical change-test-outcome triples and ships with an accepted
miss rate, tuned to catch most failures at a fraction of the cost.

**The position here is that this does not work, and the reason is mechanical
rather than statistical.** A model over that triple learns which tests
*historically failed alongside* which changes. That correlate is team habit and
directory adjacency, not causation, so it decays every time a codebase is
reorganized — exactly when selection is under the most stress — and it cannot
say why a test was chosen. A selector that cannot state its reason cannot be
audited, which is the requirement
[ADR-0039](adr/0039-the-digest-is-the-proof-the-trail-is-the-explanation.md)
exists to enforce, and it fails in the direction
[`selecting.md`](../selecting.md) refuses: a miss is silent, because the test
that should have run is not in the report to be missing from.

What does work on this question is the traceability field's answer, one field
over: **connect a test's actions and its assertions to the system under test**,
so the link is a structural fact about what the test does rather than a
correlation over who broke what. That is the AAA boundary, and this project
addresses it only for its own naming needs — the dragon rule, and the Act and
Assert vocabulary in [`scenarios.md`](../scenarios.md). Neither of those reaches
source. Nothing here joins an authored Act to the regions executed under it.

### Selection in continuous integration, and the record's age

A selector reads a record made at some earlier commit, and in continuous
integration the mainline moves while the record is made. **Elbaum, Rothermel
and Penix** (FSE 2014) measured selection and prioritization on Google's
pre-submit and post-submit streams, and selected by recent failure history
rather than by coverage. **Shi, Zhao and Marinov** (*Understanding and
Improving Regression Test Selection in Continuous Integration*, ISSRE 2019) ran
Ekstazi and STARTS over real CI histories: the failures selection missed were
almost all flaky tests, not unsafe skips.

The mainline itself is kept green by queues. The **not rocket science rule**,
as Graydon Hoare stated it for bors, tests the merge result before it lands.
**Uber's SubmitQueue** (Ananthanarayanan et al., *Keeping Master Green at
Scale*, EuroSys 2019) builds speculative combinations of pending changes and
reports thousands of commits a day; **Shopify**'s merge queue posts describe
about 400 commits a day to master. **Chromium**'s last known good revision
(LKGR) published the newest commit that passed, for blame and for syncing to.
A queue tests the merge, not whether two changes interfere in meaning, which
**Horwitz, Prins and Reps** (*Integrating Noninterfering Versions of Programs*,
TOPLAS 1989) defined.

**What it means here.** A mainline record that refreshes only the traces of
the tests a landed change selects is Ekstazi's invariant (Gligoric et al.,
above) applied per commit; we found no work that publishes a record that way.
[Journal 0078](journal/0078-a-record-behind-the-merge-base-narrows-best-effort.md)
models a record behind the merge base, what selection over it can promise,
and measures its lag here.

### How far a change widens

A dependency-based selector runs the tests of the changed unit and of
everything downstream of it. **Mill** (Li Haoyi, *Faster CI with Selective
Testing*, 2024, https://mill-build.org/blog/3-selective-testing.html) works that
way over its task graph. It maps a git diff to the modules that own the changed
files and walks breadth-first to every downstream module. The post names what
this costs: the graph is coarse, so a change to a shared module reruns tests
that never use the changed code. Many tests exercise the same setup. End-to-end
tests depend on almost everything, so nearly every change selects them. Cutting
the walk at a depth N is offered as a heuristic, and the post leaves open which
heuristic would help. It names a full run after the merge, with bisection and a
revert, as the net under any approximate selection.

How far to widen is a covering question. **Rothermel, Untch, Chu and Harrold**
(*Prioritizing Test Cases For Regression Testing*, TSE 2001) order tests by
*additional* coverage: next comes the test that covers the most requirements
no earlier test covered. Coverage-based test impact analysis in industry
(Teamscale, below) runs that order over the changed methods.

**What it means here.** The record already answers what Mill's graph cannot:
which tests ran the changed lines. A depth N is the right cut for neither a
file with no own test, whose nearest test may sit five imports out, nor a file
whose own tests already ran every changed region, which needs no importer at
all. So with no distance asked, `VARIANCE_AUTHORITY_BUDGET` runs the own
tests and then widens by additional coverage over the changed regions they
left. Distance only breaks a tie. Mill's net carries over as it stands: CI runs
every selected file in its legs, and the budget only defers.

### Parallel changes seen before the merge

**Proactive conflict detection** finds where unmerged changes meet before any
of them lands. **Palantír** (Sarma, Redmiles and van der Hoek, *Palantír: Early
Detection of Development Conflicts Arising from Parallel Code Changes*, TSE
2012) shows each developer which artifacts other workspaces are changing, and
how much. **Crystal** (Brun, Holmes, Ernst and Notkin, *Proactive Detection of
Collaboration Conflicts*, ESEC/FSE 2011) speculatively merges collaborators'
repositories in the background and reports textual, build and test conflicts
before anyone pulls. SubmitQueue's conflict analysis (above) does the same over
build targets, inside the queue.

**What it means here.** `ask concurrent` is Palantír's awareness over git's
own places — worktrees and open pull requests — at the granularity of a line
in one merge base, and it stops there: it merges nothing, builds nothing and
calls no meeting a conflict. Crystal's speculative merge and test run are the
step beyond it.

## Flake detection without a rerun

**DeFlaker** (Bell, Legunsen, Hilton, Eloussi, Yung, Marinov, ICSE 2018) is the
single most transferable result in this list. A test whose outcome changed
between two versions, and whose coverage of the *changed* code is empty, is
flaky — proven, without rerunning it once. Nothing it executed changed, so
nothing about the change can explain the new outcome.

Its shape is already ours. A run here calls a subject `changed`, walks a ladder
for what explains the movement, and stops at `unexplained`
([`composition.md`](../composition.md#why-a-component-moved)); it then reads the
subject twice and reports `unstable`
([`flakiness.md`](../flakiness.md#nothing-in-this-run-explains-it)). The `held`
list is the control group, and `flake` is the name for both halves being
present.

**And the difference is the thing worth taking.** Our `unexplained` rung is an
*absence*: no rung held. DeFlaker's judgement is a *presence*: the executed
regions were observed, and they do not intersect the diff. *Blindness is not an
answer* is this project's own rule
([ADR-0008](adr/0008-per-profile-expectations.md)), applied everywhere but here — so the
one rung that produces the finding is the one shaped the way the rest of the
codebase refuses. [Spec 0035](../specs/0035-a-flake-is-what-the-run-did-not-execute.md)
is that correction.

The neighbours are worth the same afternoon. **iDFlakies** (Lam, Oei, Shi,
Marinov, Xie, ICST 2019) separates order-dependent from non-order-dependent
flakes by running randomized orders, which is
[spec 0012](../specs/0012-order-dependence-in-a-run.md)'s literature and the
`alone` pass's. **NonDex** (Gyori, Shi, Marinov et al.) surfaces tests relying
on underdetermined API behaviour such as hash iteration order. **Shaker** (Silva,
Teixeira, d'Amorim, ICSME 2020) adds stress to make concurrency flakes
reproducible instead of rare — the opposite lever to `pin-animations`, and one
we have no equivalent of.

## Fault localization

**Tarantula** (Jones & Harrold, ASE 2005) reads the coverage matrix as
suspiciousness: a region entered by few tests, one of them failing, is
characteristic. **Ochiai** (Abreu, Zoeteweij, van Gemund) is the same idea with
a better coefficient and has beaten Tarantula in repeated replications;
**Barinel** and **DStar** follow it. If a suspiciousness number is ever computed
from our coverage index, Ochiai is the default and Tarantula is the historical
reference.

**Delta debugging** (Zeller & Hildebrandt, TSE 2002) is the general form of
`git bisect`: given a change set that moved forty subjects, `ddmin` reduces it
to the minimal hunk responsible. It belongs to the *attribute* rung of
[`instruments.md`](../instruments.md) and there is nothing like it here.

**Chippy** ([atlassian-labs/chippy](https://github.com/atlassian-labs/chippy))
localizes in the running React app rather than in a test run, production builds
included: it maps a live element to its component and, outside a minified
production build, its source line; it finds where
a render cascade started, records what each commit held, and separates the
trigger of a slow interaction from the renders that came with it. Its React
probe reads the renderer root's `memoizedUpdaters`, and that read is the
precedent the Eyes update initiator took
([journal 0039](journal/0039-the-updater-had-a-location.md)); its helper,
extension and page registry were not taken. The line between the two is the
test: variance answers about tests and the code under them, and render causes,
commit contents and profiling of the running product are Chippy's, deferred to
and not rebuilt here.

## Web UI difference

**XPERT** (Roy Choudhary, Prasad, Orso, ICSE 2013) detects cross-browser
incompatibilities by comparing structure and layout rather than pixels, and then
localizes to the responsible element. **WebSee** (Mahajan & Halfond, ICST 2015)
does presentation-failure localization from an expected image down to the DOM
node and CSS property at fault.

Both are the published form of the argument
[ADR-0018](adr/0018-a-component-hash-covers-its-own-nodes.md) makes, and both
went further than we have on one axis: they name the responsible **CSS property**,
where we stop at a component, a band and a `file:line`. Anyone building
culprit-naming for a moved component hash should read them first. The commercial
row — Percy, Chromatic, Argos, Applitools — is
[`compare-visual-review.md`](../compare-visual-review.md) and stays there,
but for what it does, by default, to a page nobody is using.

### A page nobody is using

What the three hosted services do about the pointer, focus, time and motion, by
default, as their own documentation states it:

| | Hover | Focus | Clock | Reduced motion | CSS animation | Script animation |
| --- | --- | --- | --- | --- | --- | --- |
| **Chromatic** ([animations](https://www.chromatic.com/docs/animations/), [media features](https://www.chromatic.com/docs/media-features/), [hover and focus](https://www.chromatic.com/docs/hoverfocus/)) | Not reset | Not released. A focus ring outside the story's root is trimmed; the author pads the story | Not frozen. No option; the author mocks `Date` in the preview, with `isChromatic()` to tell the two apart | Off. `prefersReducedMotion: 'reduce'`, per story or per test | Paused at the last frame, `pauseAnimationAtEnd` | Not touched; the author turns the library's animations off |
| **Percy** ([dynamic data](https://www.browserstack.com/docs/percy/stabilize-screenshots/dynamic-data), [animations](https://www.browserstack.com/docs/percy/stabilize-screenshots/animations), [hover](https://www.browserstack.com/docs/percy/common-issue/hover-state), [pseudo-classes](https://www.browserstack.com/docs/percy/percy-snapshot-config/configure-pseudo-class)) | Never captured: the DOM is serialized and painted again elsewhere | Captured only for selectors named in the pseudo-class configuration, and only if the element already holds it | Not frozen. The author freezes it, with `cy.clock` or MockDate | Not mentioned | Frozen at render, server-side | Not touched; the author turns the library's animations off |
| **Argos** ([Playwright SDK](https://argos-ci.com/docs/reference/playwright), [date and time](https://argos-ci.com/docs/learn/reliability-and-flakiness/flaky-tests/stabilize-date-and-time)) | Hover effects disabled, `disableHover`, on by default | Not released; carets are hidden, `hideCarets` | Not frozen. The author hides the date or installs Playwright's clock | Not mentioned | Not among the documented `stabilize` options | Not mentioned |

None fixes the clock, the one that offers reduced motion leaves it off, and only
Argos turns hover off. None of the three names timezone or locale. The
default here fixes `Date`, asks for reduced motion, and reads with the pointer
off the page and nothing focused, and because a reading is compared by its
environment key, the fixed instant is part of the key
([ADR-0088](adr/0088-a-page-is-read-as-nobody-is-using-it.md)). What it
fixes is `Date` alone: Playwright's own fixed clock replaces the timers and
frames too, and is the reason it is not the mechanism.

### How far a pixel's colour moves before it counts

Every tool below counts a pixel through `pixelmatch`'s YIQ metric, and they
disagree by a factor of twenty on where a change starts:

| | Default `threshold` |
| --- | --- |
| **Playwright** `toHaveScreenshot`, 1.62.1 | `0.2` |
| **`pixelmatch`** itself | `0.1` |
| **jest-image-snapshot** ([README](https://github.com/americanexpress/jest-image-snapshot#optional-configuration)), 6.5.2 | `0.01` |

At `0.1`, a border colour moved from `#2f3437` to `#3a4043` is no change at all.
The default here is jest-image-snapshot's `0.01`, and
[ADR-0026](adr/0026-ignored-is-not-unchanged.md) holds the measurements that
chose it.

## Work that outgrows its input

**trend-prof** (Goldsmith, Aiken & Wilkerson, FSE 2007) runs a program on inputs
of several sizes, counts how often each basic block ran, and fits a power law to
each count against the size. A block whose exponent is above the program's is
where the cost grows. The visit slope that
[`cases/superlinear-case`](../../cases/superlinear-case/README.md) reads from
stories at doubling sizes is this method, with a function's visits in place of a
block's count and differences in place of a fit, so the fixed cost of loading
the code drops out.

**Algorithmic profiling** (Zaparanuks & Hauswirth, PLDI 2012) and **aprof**
(Coppa, Demetrescu & Finocchi, PLDI 2012) find the size within one run: a
loop's input, or the memory cells a routine reads first, measured against the
work it did. `--growth` takes the same view, with the length of the list a call
is handed as the size. That is its blind spot on the inventory: where the size
is a count of appends, no list is handed, and it marks nothing.

**Toddler** (Nistor, Song, Marinov & Lu, ICSE 2013) marks nested loops whose
inner iterations read memory in a similar pattern each time round: redundant
traversal. `--repeats` and `--amplifiers` answer the same question from calls
rather than loads.

**Jin, Song, Shi, Scherpelz & Lu** (PLDI 2012) studied 109 performance bugs from
five projects. Most were fixed by a small change to the calls made or to the
condition that guards them, and those fixes, read as rules, found 332 more. The
fix patterns in the skill's
[superlinear reference](../../packages/cli/skills/variance-authority/references/superlinear.md)
are kept for the same use.

**Defects4J** (Just, Jalali & Ernst, ISSTA 2014) and **BugsJS** (Gyimesi et al.,
ICST 2019) keep real bugs as the version before the fix and a test that tells
them apart, so a tool is scored against what happened. The inventory keeps
performance cases the same way: the code before each fix, recorded at doubling
sizes, with each detector's verdict labelled.

## Coverage adequacy

The field that asks whether a suite is good enough, as opposed to which of it to
run. It is the one our own [journal 0067](journal/0067-a-hundred-percent-bought-one-witness-per-region.md)
walked into: a package at 100% lines whose regions have a median of two
witnesses, beside another at 100% where every region has one.

**Coverage is necessary and not sufficient, and this is settled.** Low coverage
proves a weak suite; high coverage proves nothing, because a test with no
assertion executes lines exactly as well as a test with one. Once a percentage
becomes a target it stops measuring — Goodhart, and the worthless tests written
to clear a threshold are the standard observation.

**Mutation testing** is the field's answer, and it is the strong one. Inject a
fault, see whether the suite notices; the mutation score covers execution *and*
assertion where coverage covers only execution. **Petrović, Ivanković, Fraser &
Just** (TSE 2022) is the industrial datapoint: Google runs it inside code
review, surfacing a selected sample of mutants in changed code as review
findings rather than as a batch score, because the full analysis is too
expensive to run whole. **Stryker** (JavaScript) and **PIT** (Java) are the
tools within reach.

**Checked coverage** (Schuler & Zeller, ICST 2011) is the closer relative and
the cheaper one. It takes a dynamic backward slice from the assertions and
counts only the code an oracle actually *checks*, so a line executed by a test
that never looks at the result is not covered. They reported it more sensitive
to oracle decay than mutation testing, at a fraction of the cost. It is the same
slice **SCOTCH+** takes one field up, used for adequacy instead of traceability.

**Test gap analysis** (CQSE / Teamscale) is the industrial form nearest to what
we hold: intersect *changed since the last release* with *executed by any test*
and report the methods in neither. Its **testwise coverage** upload format is
per-test coverage as an interchange artifact at method granularity — the closest
published thing to our record's rows, and the evidence that a per-test format is
a thing somebody already needed.

**Combinatorial coverage measurement** (Kuhn et al., NIST IR 7878, 2012, and
NIST's CCM tool) measures the share of t-way combinations of configuration
values a test set arranged. It is the field's reading of *was anonymous ×
timeout ever tested*, taken over the inputs alone: it cannot say whether the
combination reached the code it was arranged for. **QuickCheck's `classify`,
`label` and `cover`** (and Hypothesis's `event`) report which labelled
scenarios the passing cases held, and `cover` fails a run whose scenario is
under-represented: the closest existing form of *why did the others pass*,
over generated inputs and without the code they reached. **Trace queries**
(TraceQL, Honeycomb) filter spans by attribute with conjunction and negation,
over production traces rather than a suite's cases. A witness in
[spec 0103](../specs/0103-a-behaviour-names-the-cases-that-witnessed-it.md)
joins the arranged state, the case's name and the region on one case.

**Per-test coverage exists as a feature and not as a metric.** JetBrains IDEs
track it and answer *show tests covering line*; **Parasoft Jtest** records
covered code per test case; **Wallaby.js** puts per-line covered / not-covered /
partially-covered indicators in the editor as you type. All three are lookup
tools — you ask about a line and get the tests. None of them aggregates the
inverse into a number, and none reports *this region has one witness* as a
finding.

**What it means here.** Two positions come out of that gap, and one warning.

The gap is real: nobody found reports witnesses per region as a suite-level
signal, and our record already carries what it needs — every region holds the
test files that entered it, and those files have names. Our own numbers say the
signal is not redundant with the one everybody quotes: over this repository's 31
packages with fifty regions or more, the line percentage ranks with regions
entered at ρ = 0.62 and with the single-witness share at ρ = 0.26.

The warning is that **witness count is not assertion strength**, and the two
must not be conflated on a product page. A region entered by six tests that
assert nothing about it has six witnesses and no evidence. Schuler & Zeller
measured the difference and Petrović et al. shipped the stronger answer; we
record reach, not checking, and any claim that our reading beats a percentage
has to say which of the two it is beating it on. Nothing here slices to the
assertion, and [spec 0035](../specs/0035-a-flake-is-what-the-run-did-not-execute.md)
is the nearest place that changes.

### Reduction: what a test adds alone

**Harrold, Gupta and Soffa** (*A Methodology for Controlling the Size of a Test
Suite*, TOSEM 1993) started the field: keep a representative subset of a suite
that meets every requirement the whole suite meets, and drop a test whose
requirements the others already meet. The smallest such subset is hard to find,
so a heuristic approximates it. A requirement is anything mapped to the tests
that satisfy it, and they showed it with data-flow testing.

What that costs was measured twice, with opposite answers. **Wong, Horgan,
London and Mathur** (*Effect of Test Set Minimization on Fault Detection
Effectiveness*, ICSE 1995) shrank test sets with coverage held constant and
found little or no loss of fault detection. **Rothermel, Harrold, Ostrin and
Hong** (*An Empirical Study of the Effects of Minimization on the Fault
Detection Capabilities of Test Suites*, ICSM 1998; with von Ronne in place of
Ostrin, *Empirical Studies of Test-Suite Reduction*, STVR 2002) asked the same
question on other suites and found that minimization can severely
compromise it. Coverage kept is not detection kept, and
[`on-testing.md`](../on-testing.md#coverage-opens-the-question-it-does-not-close-it)
tells its reader so.

**Shi, Gyori, Gligoric, Zaytsev and Marinov** (*Balancing Trade-offs in
Test-suite Reduction*, FSE 2014) changed the requirement and the yardstick. A
test is kept for the mutants it kills, a reduced suite may give up some
requirements for size (*inadequate* reduction), and a reduction is judged over
the versions after the one it was cut on. They compared reductions on 18
projects, 261,235 tests and 3,590 commits. Reduction by statement coverage cut
suites by 62.9% on average and lost up to 20.5% of killed mutants; reduction by
killed mutants lost none, with reduced suites 11.9 percentage points larger.
The reductions held across the later versions, whichever requirement they
used.

**What it means here.** What one test adds over the tests inside it is
[ADR 0086](adr/0086-a-subject-is-read-as-the-narrower-subjects-inside-it.md)'s
`own` / `reached` split, which that ADR sets against minimization, and
whether a suite can lose a test is checked by removing one candidate at a time
and seeing that the rest still fail for its risks, as
[`own-fewer-tests.md`](../own-fewer-tests.md) tells its reader. Neither reads
redundancy from coverage alone, and Rothermel et al. measured what that would
cost.
[#2039](https://github.com/Variance-Authority/variance-authority/issues/2039)
proposes reading a test as unique or redundant by the breaks it alone notices,
over the tests a team already has, naming a candidate rather than deleting one.
That is Shi et al.'s redundancy with killed mutants as the requirement: a test
is redundant when the others kill every mutant it kills, so two tests that kill
the same mutant are each redundant, and a suite can lose only one of them. Shi
et al.'s yardstick is the check that reading would not make: whether a
reduction cut at one commit still loses nothing at the next. In their projects
it did.

### Recorded sessions in place of tests

**Mugshot** (Mickens, Elson and Howell, *Mugshot: Deterministic Capture and
Replay for JavaScript Applications*, NSDI 2010) is the published form. It logs
the events and nondeterministic inputs of a running JavaScript page in an
unmodified browser, so a past execution can be replayed exactly, and reported
20–80 KB of log a minute and a slowdown of about 7% for games with high event
rates. It was built to replay an execution for debugging and analysis, not to
test a change.

**Meticulous** turns the same capture into regression testing, and its own
documentation states the mechanism. A script tag on development and staging
environments, or on every environment including production, records the sessions
people and agents run there, with their user events, browser storage, and every
request and response body, and agents generate more sessions where coverage is
thin. It keeps a set of sessions chosen to cover the code they ran together, and
replaces sessions that "no longer add unique coverage". On a pull request it
replays the sessions that run the changed code on base and head with "no live
backend": by default each request the browser makes is answered from the
recording, and a recording that no longer matches is patched from a newer
response of the same shape. A team can choose which requests pass through to the
running app, and a Next.js App Router app passes its server-component requests
through by default. It compares the screenshots pixel by pixel, in a browser it
describes as deterministic at every layer. Its figures (runs under two minutes,
noise down "a couple orders of magnitude") name no codebase and no baseline, and
a co-founder's case for replacing hand-written tests (Quentin Spencer-Harper,
*Testing Frontend — Lessons from over a million lines of TypeScript at
Palantir*, meticulous.ai, January 2025) is argued, not measured.

**What it means here.** Meticulous replaces a team's tests with recorded
sessions, where this project reads the tests a team has, and the session
capture and recorded network replay it is built on are what
[#2041](https://github.com/Variance-Authority/variance-authority/issues/2041)
lists as not this project's. Two of its parts sit in fields above. Its
retirement rule is reduction by coverage, the requirement Wong et al. and
Rothermel et al. measured with opposite answers. Its answer to flakes is an
environment that cannot vary, where DeFlaker's is a judgement over what a run
executed, and it publishes no flake rate to set beside either. The nearest
decision here is narrower: a visual session detects what one subject left
behind for the next instead of rinsing the world between them
([ADR 0009](adr/0009-sessions-detect-instead-of-rinse.md)).

## Codebase orientation for agents

The field that asks where an agent should read before it edits. It splits into
three layers, and the products in it differ by which layer a model produces:

- **Structure** — declarations, imports, exports, consumers. Deterministic,
  cheap once indexed, the same answer every time. The parser, git and the
  manifest own it (ADR-0069).
- **Retrieval** — which pieces matter for *this* task. Query-dependent.
- **Understanding** — what a flow means and why. Model-written, per task, and
  the most expensive.

**Aider's repository map** (tree-sitter tags ranked on a file-reference graph,
cut to a token budget) is the structure layer pushed into every prompt. No
model decides it; the budget decides how much of it the agent sees.

**Cognition's SWE-grep / Fast Context** (blog, 2025-10-16) is the retrieval
layer, trained. A small model runs up to eight parallel `grep`/`glob`/read calls
per turn for about four turns and returns **files and line ranges, not a
summary** — their stated reason is that a fast model's summary can draw a wrong
conclusion and mislead the strong one, and that a range list is gradeable where
prose is not. They report agent trajectories spending over 60% of the first turn
on retrieval. It sits inside the loop: the user asks nothing extra.

**Windsurf Codemaps** (Cognition, 2025-11-04; lineage Ask Devin → DeepWiki →
Codemaps) is the understanding layer, per question. An agent (SWE-1.5 or Sonnet
4.5) explores from a prompt and writes a hierarchy of files and functions with
explanations; every map is a snapshot. The announcement states the effect on
Devin and Cascade was not yet benchmarked, and proposes an open `.codemap`
protocol. It survives as a feature, not as the representation the agent works
from: getting one is an extra step (generate, read, `@mention`), and generating
one is a second exploration, which is the cost the map was meant to save.

**What it means here.** `variance ask` is the structure layer with retrieval
left to the asking model — the position [`orientation.md`](../orientation.md)
takes, and the one SWE-grep's summary finding supports from the other side. Two
things follow for us:

- The moat is not structure. Structure is a commodity (LSP, SCIP, repo maps, an
  agent that greps well). None of the three reads **what ran** — the
  `refreshToken → SSR` kind of question is a reach and journey question, and no
  static layer answers it.
- Codemaps failed at adoption as much as at architecture: a tool the agent must
  know to call is a `@codemap` step. Skills and the session daemon (spec 0056)
  are what put `ask` inside the loop, and whether they do is unmeasured —
  [spec 0013](../specs/0013-a-real-agent.md) is marked not proven.

Compass is the understanding layer, persisted and question-cut rather than
generated per task, and wired to code by coordinates. Codemaps' risk was cost
per question; Compass's is staleness, which its own `growth-and-drift.md` says
no structural comparison sees. The rule for both: **derive what an owner knows;
declare only what no owner knows.**

**TDAD** (Alonso, Yovine & Braberman, arXiv 2603.17973, 2026) measures what
an agent should be told before it edits. Built from an AST code-to-test graph
with weighted impact analysis, it hands the agent the tests a change is most
likely to break, and the agent reads them with `grep` and runs them with
`pytest`. In a 100-instance SWE-bench Verified experiment using a quantized
Qwen3-Coder 30B, the test-first prompt produced a 9.94% test-level regression
rate against 6.08% for the plain prompt. The increase was concentrated in
catastrophic failures, a few patches that broke every test they were checked
against, and the arms differed in more than the prompt: they ran one after
another, and which skill file and test map the third arm used is not clear.
The result does not establish that genuine test-first development increases
regressions. The more defensible finding is that generic workflow instructions
were not enough to prevent destructive patches, while targeted test-impact
information was associated with much lower aggregate breakage, 1.82%, in this
experiment. The samples are small, no significance test is run, a second model
on 25 instances regressed nothing in either arm, and it is a preprint. Its map
is static and file-level, and says nothing of when it was built; ours is
recorded per case. For us, it means an answer names the facts and the
questions they open, and a workflow instruction is no substitute for them
([spec 0106](../specs/0106-a-need-names-its-next-move.md)).

**CodeScaleBench** (Jarmak, [Why coding agents fail in large
codebases](https://sourcegraph.com/blog/why-coding-agents-fail-large-codebases),
Sourcegraph, 2026) scores 1,281 agent runs on tasks in more than 40 large open
source repositories in nine languages. It compares runs with local tools alone
(grep, file read, glob) against runs that also had Sourcegraph's keyword search,
semantic search and find-references. It names five failures and calls them
"context problems, not intelligence problems": lost in the codebase,
wrong file or wrong symbol, partial completion, tool thrashing, and context
overflow. The reported effect of search on reward changes sign with size: −0.080
below about 400K lines, +0.259 from 400K to 2M. Multi-repository tasks gained
more F1 than single-repository tasks (+0.209 against +0.085). Runs with search
cost 30% less and took 38% less time, which the post attributes to no longer
thrashing. In one case, an agent tracing a feature through the 1.4M lines of Go
in Kubernetes had nothing after 6,000 s with local tools alone. With search it made 8
keyword and 6 semantic searches, then one find-references call, and finished in
89 s. In another, a refactor reached 2 of the 7 files it had to change. One
finding cuts the other way: more tools sometimes made a run worse, which the
post puts down to agents not being told when to use each one. The benchmark and
the post come from the vendor whose tools they test. The post leaves its
methodology to a [companion post](https://sourcegraph.com/blog/codescalebench-testing-coding-agents-on-large-codebases-and-multi-repo-software-engineering-tasks),
names no model, and cites nothing for its claim about long contexts.

**What it means here.** `search`, `symbol` and `uses` are the nearest we have
to its keyword, name and find-references calls; `uses` reads imports, not calls. Its warning applies to them too: a tool the agent is
not told when to call is the `@codemap` step again. So the skill states an order
and a completion check, not only a list of commands. The order is to name the
code before opening it. The check is that the importers `uses` lists for a
changed name are in the diff or named as left alone. None of the five failures
is read from what ran, and partial completion is where the record adds most: a
changed name's `uses` lists the importers, and `covering` names the tests that
ran each one. Whether `ask` helps an agent is measured the way this post
measured it, on large public repositories, never on this
repository.

**Crossing facts about files** is a query language's job, and the field has
two ends of it. Code search — Sourcegraph's `file:`, `content:` and
`type:symbol` filters, GitHub code search's `path:` and `symbol:` qualifiers —
combines facts with `AND`, `OR` and `NOT`, but each fact is about the file's
own text or path; none of them is *reachable from this file along the
imports*. Relational code databases — CodeQL's QL, Meta's Glean with Angle,
Datalog engines such as Soufflé used for program analysis — express any join,
reachability included, at the price of a language the asker must write and a
database the build must extract. `variance ask discover` sits between:
fixed operands (reach, imports by name, declarations, path, text), each read
whole from the index the other questions already read, crossed and subtracted,
with no `or` and no user-written query. `variance ask intersection` takes the
same step one level up: its operands are whole questions, each read uncapped,
which is the composition a query language gives for free and a fixed set of
questions has to name.

**Grouping a search answer by structure** answers the step before reading:
which part of the codebase do these words land in? CodeScaleBench's first two
failures, above, are an agent without that step: a flat list of hits across
dozens of directories, followed import by import, or the wrong one of them
picked. The post names the gap as tools to narrow the search space, narrows by
package and by a hand-written scope, and says nothing of layers. The field has
three ways to group results:

- **By path or declaration.** IntelliJ IDEA's Find Usages groups usages by
  module, package, directory and usage type. Sourcegraph's `repo:` and `file:`
  filters and GitHub's `repo:` and `path:` qualifiers narrow by path, but only
  to a scope the asker already wrote.
- **By vertical.** Aggregated web search picks which verticals a query belongs
  to before it ranks inside one (Arguello, Diaz, Callan & Crespo, *Sources of
  evidence for vertical selection*, SIGIR 2009).
- **By cluster.** Scatter/Gather clustered a whole collection by text, and the
  reader picked clusters to gather and cluster again (Cutting, Karger, Pedersen
  & Tukey, SIGIR 1992); Hearst & Pedersen (SIGIR 1996) applied it to a query's
  results. Information foraging (Pirolli & Card, Psychological Review, 1999)
  names that choice: a reader picks a patch by its scent, then reads inside it.

Conway (*How do committees invent?*, Datamation, 1968) is why a codebase has
such groups at all: a system's structure follows the organisation that built
it. The layer is Lakos's levelization ([`on-dependencies.md`](../on-dependencies.md)).
None of the three ways groups by the import graph, and here the code map
already computes each area, its dependency layer and its foundation or
application role (ADR-0082). Placing a search hit on that map would give groups
that are the same on every run and that no model drew, each area a scope a
follow-up search can enter; that is what
[#1652](https://github.com/Variance-Authority/variance-authority/issues/1652)
proposes. Whether it saves the calls CodeScaleBench counted is measured the
way it measured them: on large public repositories, never on this one.

## Architecture that keeps what matters

The field that asks which facts about a codebase deserve to be remembered, and
what may be forgotten. It splits by who decides what matters: a model, a
person, or a measurement.

**Archify** (`tt-a1i/archify`) is the model. An LLM writes the whole
architecture as JSON, following prose defaults ("led by the main user
journey", "accurately named subsystems"), and stops when every responsibility
has a source it cites. No count of nodes is a target or a ceiling. Code only
validates and renders, and `archify compare` diffs two snapshots by exact id.
Git is read only to check that a cited path and line exist: no history, no
co-change, nothing that ran. Its own benchmark scored 8 of 15 first passes as
usable.

**CodeScene** (Tornhill) is the person plus a measurement. Components are
declared as file globs; hotspots (change frequency × size, cut at the knee of
the distribution) and change coupling are recomputed at that grain, so a
ripple between components is kept and a file edge is dropped. Its published
figures are a vendor's. The independent version is Xiao, Cai and Kazman
(ICSE 2016, seven Apache projects): the top five architectural debts sit in
8–25% of the error-prone files and take 20–61% of maintenance effort.

**Architecture recovery has no ground truth to win against.** Garcia, Ivkovic
and Medvidovic (ASE 2013) and Lutellier et al. (ICSE 2015) scored six to nine
clustering techniques against expert architectures: the best reach MoJoFM
41–77, the winner flips in four of five cases with the dependency input
(symbol-level beats include-level by 7–12%), and one ground truth costs about
a hundred expert hours. Le et al. (arXiv 2102.09835) judge recovery by what it
predicts instead: smells on a recovered architecture predict future issue- and
change-proneness at 70–95% precision and recall, and the directory tree scores
10–20% below the recovered view.

**Imports are a minority of what changes together.** Oliva and Gerosa found 91%
of co-change links join files with no structural dependency, and a dependent
co-changes with its dependency about 32% of the time. Beck and Diehl (EMSE
2013) found co-change alone clusters worse than structure, because it is
sparser, and the two combined better than either. Silva, Valente and Maia show
what co-change costs to read: dropping commits over ten packages and edges of
weight one keeps 14–22% of commits.

**Forgetting is a policy that can be measured.** FixCache (Kim et al., ICSE
2007) keeps 10% of files, loads a fixed file with what changed beside it,
evicts the least recently used, and catches 73–95% of faults across seven
projects. Generative Agents (Park et al., 2023) score a memory by recency,
importance and relevance, decay recency from the last access, and consolidate
when summed importance crosses a threshold; consolidation was the largest
single step in its ablation. Graphiti (Zep, arXiv 2501.13956) marks a
contradicted fact with the time it stopped holding instead of deleting it.

**Two results against the obvious product.** Google deployed Time-Weighted
Risk (TWR), a ranking of files by bug-fixing commits weighted toward recent
ones, as an annotation on bug-prone files in code review (Lewis et al., ICSE
2013); FixCache did not scale to its repository and was not deployed. After
four weeks the annotation was demoted to a lint warning shown only to
reviewers with warnings enabled, and the study found no statistically
significant change in review time or comment counts: developers wanted a flag
that said what to do and why. Rahman et al. (FSE 2011) found the cache barely beat ordering files by closed
bug count. A ranking keeps its reason beside it and is measured against the
naive count.

**What it means here.** Two positions follow, and neither is built:

- Structure read from imports alone, as
  [spec 0096](../specs/0096-a-change-says-what-it-did-to-the-structure.md)
  first defined it, reads the minority signal. The facts worth keeping sit
  where the signals disagree: an import nothing executes, a crossing at runtime
  with no import, files that change together with neither, a declared edge
  nothing carries. Only this project records what ran.
- The predictive-selection rejection above stands for selection, which needs a
  cause. Co-change as a measure of what matters needs no cause, and its decay on
  reorganization is the forgetting such a memory wants. The two do not
  contradict, and a page that uses co-change says which of the two it is doing.

## Where the field contradicts us

| Our position | Who measured otherwise | What it costs us |
| --- | --- | --- |
| Finer granularity would select better | Ekstazi: file-level beat method-level, cost dominated | A claim we should stop implying until measured |
| Observation beats prediction | STARTS: static competitive with dynamic in aggregate | The mocked-module case stands; the aggregate one does not |
| One signal, exact, or unknown | TCTracer: the ensemble beat every single technique | Evidence against purity, on the attribution question only |
| The corpus is enough to argue from | Methods2Test: ground truth at a scale in-house corpora do not reach | Named in [spec 0022](../specs/0022-evidence-from-code-this-project-did-not-write.md) already |
| Naming the witnesses beats counting the lines | Schuler & Zeller, Petrović et al.: execution is the weak half either way | True against a percentage, not against an oracle-aware measure; say which |
| An index saves the agent's exploration | SWE-grep: trained parallel grep matches frontier retrieval in about four turns, with no index | The claim needs an agent benchmark in tool calls and tokens before a product page quotes it |
| A model trained on the history routes a question better than counting | Our own run: a small model on this repository's commits beat random and the prior, and lost to BM25 at the parent commit and to time-decayed kNN | Not enough labelled material; retry only with about ten times more, or a question direct algorithms cannot answer |
| Structure is the import graph, rolled up | Oliva & Gerosa: 91% of co-change links have no structural dependency | Spec 0096's first definition of an edge; a structure reading names which signal it read |

None of those is a refutation of a shipped behaviour. Each is a reason a
sentence on a product page needs a measurement behind it before it is quoted as
an advantage.
