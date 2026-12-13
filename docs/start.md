# Find out which component changed, and whether anyone changed it

Use the test, story or route that already displays the UI state you want to
review. Capture that state, check the image and approve it as the baseline
for the next comparison.

If you already have a report or a failing Playwright assertion,
[review the first capture](#run-the-first-review-loop). To try the steps
without an application, [compare two versions of a small page](tutorial-ui-evidence.md).

## Start from a state something already sets up

A **subject** is one named UI state you asked for and can ask for again — one
Storybook story, one route at one viewport, one component mounted in a test —
captured and compared under an id you choose. Pick a first subject whose state
a harness you already trust can set up: a Playwright spec, a Storybook story, a
served route. Navigation, fixtures, authentication, and readiness stay with that
harness. [Variance Authority](README.md) either keeps the document for later
rendering or takes an image the caller already painted.

With [durable retention](placement.md), you store the approved baseline
so later runs can compare the same state against it.

## The loop you are building

| Step | What you see |
| --- | --- |
| The harness puts the app in the intended UI state | Navigation, fixtures, authentication, and readiness stay where they already work. |
| The first run reports `new` | The subject was captured, and no approved baseline exists yet. |
| You approve the state | The CLI saves the candidate from the report you inspected. A Playwright snapshot update captures the state again and saves that run’s image. |
| You run the comparison again | For the same state and settings, expect `unchanged`. |

## Choose who already owns the state

Start from the place where the UI is already ready. Do not rebuild navigation or
fixtures in a second harness.

| You already have | Start here | Choose it when |
| --- | --- | --- |
| A Playwright test | [`@variance-authority/playwright-test`](start-playwright.md) | The state only exists after navigation, login, or fixture setup the suite performs. |
| A built or served Storybook | [`@variance-authority/storybook-collector`](start-storybook.md) | Story ids are the ids you want your baselines named by, and decorators or play functions already set up the state. |
| A served application, sitemap, or static build | [`@variance-authority/route-collector`](start-routes.md) | The application route, not an isolated component, is what you review. |
| Jest or Vitest with a mounted jsdom tree | [`@variance-authority/unit-test`](start-unit.md) | The unit run must not start a browser; a later CLI process renders what it captured. |
| Vitest browser mode with a mounted component | [`@variance-authority/vitest-browser`](start-vitest-browser.md) | The component is mounted in a real browser by the Vitest run itself. |
| An Rstest suite, in `jsdom` or under `@rstest/playwright` | [Rstest, both ways](start-rstest.md) | One runner covers both adoptions, and the page is the choice between them. |
| Another harness | [A custom collector or `@variance-authority/observe`](start-custom.md) | Nothing above owns the state lifecycle. |

If you have both a Playwright suite and a Storybook, both rows apply and you can
use both later. For the first subject, choose by where the state you want to
review lives: use Storybook when the story already renders it and you want the
story id as the baseline id, and use Playwright when setting that state up needs
navigation, authentication, or fixtures a story does not perform.

If you have already written a collector that plans and captures subjects itself,
you are past this chooser: [run its review loop with
`@variance-authority/cli`](start-cli.md).

Where pixels are made is a separate choice from which harness you start in. A
Playwright test can hand its document to a pinned renderer or capture the browser
it is already driving, and a collector's documents can be rendered locally or by
a renderer you host. [Choose from the state you already
have](cases.md) covers those choices.

Not every path can supply every kind of evidence. Browser accessibility evidence
needs a browser, and `file:line` [attribution](attribution.md) needs a build that
keeps source locations. Where a path cannot supply something, the result leaves
it out rather than guessing.

## Bound the first subject

Give the state an id that survives a renamed test title or route, such as
`cart/empty`. Select the smallest root that contains the behavior you are
reviewing — the cart, not the whole page. Shared chrome and unrelated updates
then stay outside the subject.

Keep the first state deliberately ordinary:

- its inputs are controlled by the existing harness;
- its ready condition is explicit;
- its fonts and images are available to the renderer you chose;
- its root is on the page before capture begins.

If the root is missing or the ready condition never holds, the run reports a
collection failure for that subject. That is not a visual result, and it is not
an `unchanged`: fix the boundary the run names.

## Run the first review loop

Choose the approval step by where you saw `new`. It means the state has
no approved baseline yet.

**In a Playwright test**, `assertUnchanged` fails on the first observation.
[Review the test and update its snapshot](start-playwright.md#review-accept-and-prove-the-rerun).
The update runs the test again and saves a fresh capture. Inspect the files
it wrote, then run that test without the update flag.

**In [Vitest Browser](start-vitest-browser.md#run-the-first-review-loop)**,
an update saves a fresh capture. The assertion can still fail on that run.
Check the saved files and run the test without the update flag.

**In [Rstest with a live page](start-rstest.md#in-place-observe-the-page-the-test-is-already-driving)**, inspect the
page before running the scoped snapshot update. It takes a fresh capture.
Check the files and rerun normally.

**In a durable CLI report**, including one from deferred unit or Rstest
captures, keep the report and its images together and go straight to the
HTML step below. A new run can replace them.

To produce your first report, run these commands from the project where you
[installed the CLI](../packages/cli/README.md#install) and configured the
collector. These examples use `variance.config.json` in the current directory
and `.variance/report.json` as the report path.

```bash
npm exec -- variance doctor
npm exec -- variance run
```

With one new subject, expect `1 new`. The [build gate](gates.md#the-gate)
can return `0` before you approve anything. Write the HTML beside the JSON
report.

```bash
npm exec -- variance report --format html > .variance/report.html
```

Open `.variance/report.html` in your browser. Check the image, the state
and its id. If the image shows a loading screen or the wrong data, fix the
setup and repeat the capture and review.

When the image is right, replace `cart/empty` with the id you inspected.

```bash
npm exec -- variance accept cart/empty
```

Check for `[accepted] cart/empty` or your chosen id. The CLI saves the
candidate that the report names. If the command refuses it, read the reason
and correct the problem before you try again.

Run the comparison again without changing the page.

```bash
npm exec -- variance run
```

Look for `unchanged` for the state you approved. If you see `new` again,
check the id and [where the baseline is stored](placement.md).

## Read what came back

| Result | What you do |
| --- | --- |
| `new` | [Review the first capture](#run-the-first-review-loop) in the tool that produced it. |
| `unchanged` | The comparison found no difference requiring review. [Check the document and pixels separately](tutorial-ui-evidence.md#read-both-signals) if the markup matters. |
| `changed` | Read the reason and inspect the difference. Where the report names a component, [trace it to source](attribution.md) or [compare across states](composition.md). A browser accessibility change can have no differing pixels. |
| `changed`, with a different renderer identity | Check the browser, platform, scale factor, fonts and [stabilization settings](stabilization.md) before accepting the difference. |
| Collection failure | The run could not read the subject at all, so it has no visual result. Fix the boundary it names. |

## Choose the next question

Once one subject is through the loop, add only the evidence the next decision
needs:

- resolve a changed region to a component and `file:line` with
  [attribution](attribution.md);
- separate a change somebody authored from an unstable subject, and name the
  input a component saw differently, with [parting](parting.md) and
  [flakiness](flakiness.md);
- select the subjects a source edit can reach with
  [source reach](source.md) and [test selection](selecting.md);
- choose ephemeral, directory, Git LFS, or remote retention with
  [baseline placement](placement.md);
- ask whether the same component held in every other subject that rendered it,
  with [composition](composition.md);
- read presentation or runtime behavior without a stored baseline with
  [presentation intelligence](presentation.md) and
  [runtime scenarios](scenarios.md).

The [documentation overview](README.md) resumes from any of those results.
