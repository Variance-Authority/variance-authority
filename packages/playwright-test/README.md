<p align="center"><img src="https://variance-authority.dev/mark.svg" alt="Variance Authority mark" width="72"></p>

# @variance-authority/playwright-test

> Add a source-aware visual observation to a Playwright test that already gets the app into the state, on desktop and emulated mobile devices.

Part of [Variance Authority](https://variance-authority.dev).
Point your coding agent at [`llms.txt`](https://variance-authority.dev/llms.txt).

Your Playwright test already navigates, authenticates, mounts data and
waits for the application. `observe` captures a locator's document, repaints it
with a separate renderer by default, compares it with the approved baseline and
returns an observation. In-place capture screenshots the live locator instead.
`assertUnchanged` fails on a different verdict; where source evidence is
available, the result can name components behind changed pixels. To run one test
for desktops and phones, see [Mobile visual regression testing](https://variance-authority.dev/docs/mobile-visual-testing).

## What an observation returns

A changed subject reads like this:

```
cart/empty: changed — 1530 pixels differ
2 region(s), ordered by area — no causes were supplied, so this
ordering measures displacement rather than blame:
  511px — Stack
  86px — Toggle
      in checkbox "Mark as done"
      examples/todomvc/src/ds/components.tsx:107
```

A **subject** is one named UI state you asked for and can ask for again —
`cart/empty` above is the `subjectId` you passed. A **baseline** is the last
image of that subject you approved; later runs compare against it. A **region**
is a box of contiguous changed pixels, attributed to the component that drew it.

`test` and `expect` stay Playwright's. This package exports neither, so your
suite keeps the runner, fixtures, matchers and import paths it already owns.

## Compared with `toHaveScreenshot()`

Keep `toHaveScreenshot()` when `1530 pixels differ` is the answer you want; the
two can assert on the same page in the same test. Three things are different
here:

- **The failure message names components.** Where the engine or a source index
  supplies them, it also names the file and line behind them — the sample above
  is the whole message, with no image opened.
- **A baseline records the browser, platform and scale it was painted under.**
  A baseline recorded elsewhere is compared, and the failure opens with what
  moved — engine, platform, scale — rather than leaving a wall of differences
  you would have to read through.
- **The document, the pixels and the browser's accessibility tree are three
  separate results.** A role or accessible name that changed without repainting
  anything still returns `changed` — with Playwright's own ARIA snapshots from
  before and after retained beside the image.

## Install

```bash
npm install --save-dev @variance-authority/playwright-test @playwright/test
npx playwright install chromium
```

The second command is there because Playwright's browser binaries do not arrive
with an `npm install`. The test hands over a `Page` it has already opened, with a
viewport set.

## Add an observation to a test

Keep importing `test` and `expect` from the suite's existing owner. Pass the
opened `Page`, a bounded `Locator`, and Playwright's `TestInfo` to the additive
helper. Save the first example as `cart.spec.ts` and replace the URL,
button and locator with the ones that show your application's empty cart.

```ts
import { test } from '@playwright/test';
import { assertUnchanged, observe } from '@variance-authority/playwright-test';

test('the cart survives an empty basket', async ({ page }, testInfo) => {
  await page.goto('https://example.test/cart');
  await page.getByRole('button', { name: 'Clear' }).click();

  const observation = await observe(page, page.getByTestId('cart'), testInfo, {
    subjectId: 'cart/empty',
  });

  assertUnchanged(observation);
});
```

`observe` creates and closes its renderer around one observation. It returns an
`Observation`; `assertUnchanged` is a plain assertion helper, not a replacement
for Playwright's `expect`. A test may also inspect `verdict`, `regions`,
`missingFonts`, `signals`, or diagnostics before deciding what to do. `signals`
is where the document, pixel and accessibility results are kept apart.

For several observations in one test, keep one renderer alive explicitly:

```ts
import { test } from '@playwright/test';
import { assertUnchanged, createVariance } from '@variance-authority/playwright-test';

test('the cart states', async ({ page }, testInfo) => {
  const variance = await createVariance(page, testInfo, {
    baselines: 'test-artifacts/variance-baselines',
  });
  try {
    assertUnchanged(await variance.observe(page.getByTestId('cart')));
    assertUnchanged(await variance.observe(page.getByTestId('summary')));
  } finally {
    await variance.close();
  }
});
```

## Establish the first baseline

For the first example, assume one Playwright project and a file containing
only this test. For multiple projects, add `--project` with the project
name to each command.

```bash
npx playwright test cart.spec.ts --grep 'the cart survives an empty basket'
```

Without a baseline the assertion fails with `cart/empty: new`. Inspect the
state at the observation step in Playwright's UI. Check the test list and
project before updating. An update takes a **fresh capture** and can also
change other snapshots in the selected tests.

```bash
npx playwright test cart.spec.ts --grep 'the cart survives an empty basket' --update-snapshots=changed
```

A successful promotion returns `unchanged` and explains the prior verdict.
Both `changed` and `all` enable updates. Playwright's default `missing`
leaves these baselines alone. Inspect the new `.webp` and `.json` in
`.variance/baselines` and repeat the first command without an update.
The assertion should pass. See the [worked Playwright review](https://variance-authority.dev/start/playwright#review-accept-and-prove-the-rerun).

Use an explicit `subjectId` for long-lived baselines. When it is omitted, the id
comes from the test title path; renaming the test then produces `new` instead of
silently comparing against a baseline that may describe another scenario.

## Name the file behind a changed region

Attribution names a component. Turning `Toggle` into `examples/todomvc/src/ds/components.tsx:107`
is a separate hop, and there are three ways it happens.

**Nothing to do, on Chromium.** The page agent keeps the component functions
React actually called, and the session queries Chromium over CDP for where each
one was compiled from, mapping the answer back through the served source maps to
a repository file. This is why the sample at the top of this page has a file on
it with no configuration. It covers only components that rendered. On WebKit and
Firefox there is no equivalent, the reader notes it once, and nothing is added.

**A `SourceIndex`, for everything else.** A `SourceIndex` is plain data — a map
from component name to the files and lines that declare it — and you hand it
over:

```ts
import type { SourceIndex } from '@variance-authority/core/attribute';

// Repository-relative paths, so the report is portable between machines and CI.
// `line` is the first line of the statement that declares the component.
export const source: SourceIndex = {
  Toggle: [{ file: 'src/ds/components.tsx', line: 107, via: 'function' }],
  Stack: [{ file: 'src/checkout/Stack.tsx', line: 12, via: 'const' }],
};
```

Write it by hand, or have a build step write it. `via` says which kind of
statement declared the name: `function`, `class` or `const`.

`@variance-authority/core` ships as a dependency of this package; install it
directly to import from it:

```bash
npm install --save-dev @variance-authority/core
```

Pass the result as `source` to `observe`, `session.observe`, `assertUnchanged` or
`toBeUnchanged`. It answers where a component is *declared*, so every instance of
`Toggle` resolves to the same line, and a name two files declare is reported as
ambiguous rather than silently resolved to one of them. The engine's answer is
laid over yours: a name Chromium located replaces your candidates for it, and a
name it never met keeps them.

Both mechanisms name a declaration. If the report must distinguish *which
instance* of a component changed, and the subject is a production React build,
`@variance-authority/jsx-source` is the build instrumentation that passes each
JSX element's own line as far as the fiber. Development React builds already
include it.

With a source index in hand, the message at the top of this page gains the
remaining line:

```
cart/empty: changed — 1530 pixels differ
2 region(s), ordered by area — no causes were supplied, so this
ordering measures displacement rather than blame:
  511px — Stack
      src/checkout/Stack.tsx:12
  86px — Toggle
      in checkbox "Mark as done"
      examples/todomvc/src/ds/components.tsx:107
```

The ordering is by changed area and the message prints that: an `Observation`
names no causes, so area measures displacement — the container that merely
reflowed sorts above the component that was edited. Do not read it as
cause-first attribution.

## Choose where pixels are made

Deferred document rendering is the default. It repaints the acquired document
through the session renderer, which may be local or remote and may reuse its
render cache. The adapter preserves the acquisition base URL but does not archive
resource bytes, so a remote renderer must be able to load equivalent resources.

For a browser the suite already pins, capture the caller-owned locator in place.
Configure Chromium with the exported rasterization arguments, then declare the
same launch recipe to the session:

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';
import { CHROMIUM_RASTER_ARGS } from '@variance-authority/playwright-test';

export default defineConfig({
  use: { launchOptions: { args: [...CHROMIUM_RASTER_ARGS] } },
});
```

```ts
import { test } from '@playwright/test';
import {
  assertUnchanged,
  CHROMIUM_RASTER_ARGS,
  createVariance,
} from '@variance-authority/playwright-test';

test('the cart states', async ({ page }, testInfo) => {
  const variance = await createVariance(page, testInfo, {
    materialization: {
      kind: 'in-place',
      browser: { headless: true, launchArgs: CHROMIUM_RASTER_ARGS },
    },
  });
  try {
    assertUnchanged(await variance.observe(page.getByTestId('cart')));
  } finally {
    await variance.close();
  }
});
```

In-place capture takes at least two screenshots and refuses them when they
disagree before consulting a baseline. It opens no second browser. The declared
headless state and ordered launch arguments cover renderer identity; they must
match the suite's Playwright configuration.

## Choose the subject deliberately

The observation accepts a `Locator`, never an unbounded page. A bounded subtree
keeps shared application chrome and unrelated CSS out of the comparison, and
gives changed regions a useful component context.

The helper always acquires the live subtree and semantic evidence. Deferred mode
then paints the document through a renderer. In-place mode screenshots the live
locator and stamps the raster with the browser identity declared by the suite.
Both modes end in the same baseline comparison and attribution path.

The helper also calls Playwright's native `locator.ariaSnapshot()` on the
subject and on React portal content belonging to it. This is separate from the
collector's portable role/name approximation: browser CSS visibility and the
engine's accessible-name computation are the evidence. The trees are retained
beside the image, so the document-digest shortcut cannot report `unchanged`
while the accessibility tree changed.

ARIA evidence is boundary-relative. An empty snapshot means the browser exposed
no accessibility nodes for that root; a snapshot need not include a parent or
children. Those are observed states and compare normally. Only an absent
accessibility field means the boundary was not observed.

## Options and composition

A **band** is the category a change falls into — `a11y`, `geometry`, `token`,
`content` or `texture`, rarest first — and every semantic difference lands in
exactly one. Bands are what a sensitivity level names, and what a report ranks
by.

### `observe(page, locator, testInfo, options)` and `session.observe(locator, options)`

| Option | Use it when | Default and boundary |
| --- | --- | --- |
| `subjectId` | The baseline should survive test-title changes. | The test title path. A renamed implicit id becomes `new`. |
| `subjectKind` | The subject is not a navigated route. | `route`. |
| `fonts` | Renderer identity must include an asserted font stack. | Omitted and reported as missing identity evidence. Values are `family/weight/style/hash`. |
| `source` | Failure output should resolve components to `file:line` on an engine that cannot be queried — WebKit, Firefox, or a component that did not render. | Omitted; regions can still name components. A `SourceIndex`, built as above. |
| `loading` | The subtree's *fallback* is the state you intend to review. | `false`. Waits for nothing, and throws if the subtree turns out to have settled (stopped showing its fallback). |
| `suspenseTimeoutMs` | The subtree legitimately needs longer than five seconds to arrive. | `5000`. `0` skips the wait and keeps the reading. |
| `wiring` | Off for a page that is not React, where walking the fiber tree visits every node and finds nothing. | `true`. Reads props, context, hook cells and keys, so *a prop changed* can be reported about a subtree whose markup did not. Its own band; turning it off changes no stored digest. |
| `holdings` | Application values behind the nodes are evidence you want kept. | `false`. Changes `structureHash` — an inert wrapper survives the collapse — so both sides of a comparison must be read the same way. |
| `stabilize` | The state your test left behind is the subject: a hovered menu, a focused field. | The standard collection recipe, which takes the pointer off the page and releases focus before each observation, and gives focus back once the observation and its screenshot are taken, so your test types where it left off. Name a list without `no-hover` or `no-focus` to keep that state: `DEFAULT_STABILIZE.filter((id) => id !== 'no-hover')`. Reduced motion and a fixed clock are set before your page loads: under `varianceFixtures` by the fixture, as `varianceStabilize` and `varianceNow` say. On a page the fixture never handed your test, such as one you opened from your own `browser.newContext()`, call `await driveBeforeTest(page)` before `page.goto()`; it sets both as the fixture does. The fixed clock is `Date` alone: timers, animation frames and `performance` keep running, and a `page.clock.install()` your test makes replaces it, so leave `freeze-clock` out with `test.use({ varianceStabilize: DEFAULT_STABILIZE.filter((id) => id !== 'freeze-clock') })` when your test owns the clock; otherwise the reading still records `freeze-clock`. Leave it out too when your test waits on a debounce or throttle timed with `Date.now()`, such as lodash's `debounce`: under a fixed `Date` it never fires. |
| `sensitivity` | This subject is not asserted on in full — a themed embed, a route under an active rebrand. | Undeclared: everything is asserted on. Takes the rule that applies here, already matched: `{ rule, reason, level }`. `level` is `strict`, `layout` (asserts on `a11y` and `geometry`) or `content` (asserts on `a11y` and `content`); the rest are absorbed however large they are, and the verdict is `ignored` with the rule's id in it — which is why it is not a threshold. |

### `createVariance(page, within, options)`

Everything a session owns for its lifetime, as opposed to what one observation
decides. A one-shot `observe` accepts `baselines` and `materialization` too, and
opens and closes the rest itself.

A session reads and paints in the timezone and locale your page runs in. The
page and its context are yours, so a context that sets no `timezoneId` runs in
your machine's timezone, and a page read on your laptop and the same page read
on a runner in UTC have different environment keys: the image is compared with
the moved timezone named as the cause. Open the context with `timezoneId: 'UTC'` and `locale: 'en-US'`
to read it as a suite under `varianceFixtures` does.

Your page is painted in the engine it is open in, under `varianceFixtures` and
here: a Playwright project with `browserName: 'webkit'` keeps WebKit baselines,
named `{title}/{name}-webkit`. WebKit and Firefox draw text the way the machine
does, so accept and compare their baselines on one operating system, or in one
container image. No test of this package runs Firefox.
[Placement](https://variance-authority.dev/docs/placement) says how an image
painted on another machine is compared.

| Option | Use it when | Default and boundary |
| --- | --- | --- |
| `baselines` | Baselines belong somewhere other than the default directory. | `.variance/baselines`. Ignored when `store` is supplied. |
| `store` | Baselines do not live in a directory at all — a remote store, a fixture, a cache. | A durable directory store over `baselines`, whose render cache is `renders/` in [the cache](https://variance-authority.dev/docs/cache), pruned when the session closes, once per process. |
| `renderer` | The suite already owns a renderer and its lifetime. | One is created and closed with the session. A supplied renderer is never closed by `close()`. |
| `bundle` | The suite deliberately builds its own page agent. | The package's bundled agent. A custom bundle must install itself both in the current document and on future navigations. |
| `tests` | The next run should be able to skip specs whose code nothing touched. | `false`. Requires the application under test to be built with `testSelectionProbes()` from `@variance-authority/sense/journal`; without a collector in the page the session says so on stderr and records nothing. |
| `materialization` | Pixels should come from the browser the suite already pinned. | `{ kind: 'deferred' }`. |
| `evidence` | Somebody will want to look at a disagreement. | Off. Under `varianceFixtures` it is on and writes into the test's own output directory, where the runner reports it from. |

### Seeing the disagreement

A verdict names the components and counts the pixels; a reviewer still asks to
see it. Point `evidence` at a directory and every subject a person stops on --
`changed` and `ignored` -- leaves a `.before.png`, an
`.after.png` and a `.diff.png` behind, and the observation records where they
were written.

The file name is the subject id percent-encoded, so the evidence for one subject
sits in one flat directory even when its id reads like a path: `cart/empty`
writes `cart%2Fempty.after.png`, not `cart/empty.after.png`. Read the paths off
the observation rather than rebuilding them from the id.

```ts
import { test } from '@playwright/test';
import { createVariance } from '@variance-authority/playwright-test';

test('the cart states', async ({ page }, testInfo) => {
  const variance = await createVariance(page, testInfo, {
    evidence: 'test-artifacts/variance-evidence',
  });
  try {
    const observation = await variance.observe(page.getByTestId('cart'), {
      subjectId: 'cart/empty',
    });
    if (observation.evidence !== undefined) {
      console.error(`  ${observation.evidence.diff}`);
    }
  } finally {
    await variance.close();
  }
});
```

`unchanged` and `new` write nothing: there is nothing to look at in the first and
nothing to compare against in the second. A subject that changed size gets a diff on the after image: rows inserted
above the content are marked, and the content they pushed down is compared where it moved to.

Off by default on the direct path, and off is a real choice: the images are the
largest thing a run can produce, and a suite that reads the verdict in CI and
opens no pictures should not pay for them. Under `varianceFixtures` the runner
already owns a per-test output directory it cleans and reports from, so there it
is on and each image is attached to the test.

### Driving Playwright from another runner

`within` is Playwright's `TestInfo` or a plain run descriptor. Suites that drive
a browser from vitest, `node:test` or a script have every fact this package
reads from `TestInfo` and no `TestInfo` to put them in, so they state them:

```ts
import { createVariance } from '@variance-authority/playwright-test';
import type { Page } from '@playwright/test';

declare const page: Page;

const variance = await createVariance(page, {
  id: 'checkout/empty-cart',
  baseURL: 'http://localhost:5001',
  accepting: process.env.UPDATE_SNAPSHOTS === '1',
});
```

| Field | Use it when | Default and boundary |
| --- | --- | --- |
| `id` | Observations do not each name a `subjectId`. | None. An observation with neither is refused rather than given an invented address. |
| `baseURL` | Recording should use the URL the page is served from. | Omitted; a service under test then sees the execution from the first observation rather than the first request. |
| `owner` | The run records which spec covered which source. | Omitted; the run records no execution against a file. |
| `accepting` | This run is the one promoting candidates to baselines. | `false`. Under `TestInfo` it is `--update-snapshots=all\|changed` and nothing else — `missing` is the flag's absence. |

The colour scheme and the device scale factor are not fields: they are read from
the page, however it came by them. The scale factor is part of the identity a
baseline records, so a change names it as the cause. Neither is in the
baseline's path: a run in which two projects would write one path is refused,
and `{project}` in the path gives each its own. Two pages of one test need
distinct `subjectId`s.

`runOf(testInfo)` is the same reading, exported for a suite that takes
Playwright's answer and overrides one field. A session that is given it with
`tests: true` cannot record its spec whole, in any runner: how many tests the
spec declares is read from `testInfo` itself. Such a spec runs every time,
unless its tests also use this package's `test`, which records it.

#### An Rstest suite

[Rstest](https://rstest.rs) drives Playwright through `@rstest/playwright`,
which hands the test body a real `Page` and no `TestInfo`. The facts are
still there, spread across three of the values the body destructures, and
`@variance-authority/playwright-test/rstest` reads them:

```ts
import { createVariance, CHROMIUM_RASTER_ARGS } from '@variance-authority/playwright-test';
import { runOf } from '@variance-authority/playwright-test/rstest';
import { test } from '@rstest/playwright';

test('cart', async ({ page, task, expect, playwright }) => {
  await page.goto('/cart');
  const variance = await createVariance(page, runOf({ task, expect, playwright }), {
    materialization: {
      kind: 'in-place',
      browser: { headless: true, launchArgs: CHROMIUM_RASTER_ARGS },
    },
  });

  try {
    expect((await variance.observe(page.locator('#cart'))).verdict).toBe('unchanged');
  } finally {
    await variance.close();
  }
});
```

The three are passed separately because Rstest requires a test body's first
parameter to be an object pattern, so there is no whole context to hand over.
`expect` is the one the body was handed, which saves importing a second.
`id` is the test's title path, `owner` is the spec relative to the project root,
the base URL is read off the `playwright` fixture's `contextOptions`, whatever
`definePlaywrightConfig` resolved it to, and `accepting` is `rstest run -u` — Rstest's default writes
snapshots that have none yet, which is an absence and not an approval.

An Rstest test that runs in `node` or `jsdom` and starts no browser is the other
adoption: it writes a capture with
[`@variance-authority/unit-test`](https://variance-authority.dev/reference/packages/unit-test) and a later CLI run
paints it. Nothing in this package is on that path.

`materialization` selects how pixels are produced; its `kind` field picks the
strategy. `kind: 'in-place'` requires `browser`, the declared launch of the
suite's own Chromium (`headless` and the ordered `launchArgs`), which is what
covers renderer identity; `stabilityChecks` defaults to `2` and cannot go lower
than two captures.

A subject photographed in place is photographed while the application is still
running, so a menu that has just opened or a snackbar sliding in will disagree
with itself between two reads. `settleAttempts` is how many times it is given to
come to rest, `3` by default; the confirming read of a failed attempt is the next
attempt's acquisition, so a retry costs a screenshot pair and no extra
round-trip. Set it to `1` to make a subject which moves at all a
failure. A subject that never holds still is still refused, and the refusal
prints how many attempts bought nothing.

Comparing the two reads misses a subject that changed and changed back between
them, so the page also records each change to the subject's elements,
attributes and text from the first read to the confirming one. Any change counts
as movement, except inside a `data-variance-ignore` region or a write that sets
the value already there, and the refusal names the element and attribute or text
that changed. The record stops at a shadow root: a change inside one is caught
only when it is still there at the confirming read.

## Record what each spec executed

`variance run --since <ref>` and `variance select --since <ref>` skip specs whose
code nothing touched. What they read is written here: a **crossing** is the fact that one test covered
one probed block of your application. Recording them requires the application
under test to be built with `testSelectionProbes()` from
`@variance-authority/sense/journal`.

Recording joins every observation in one spec file to that file: the runner's
unit of execution is the file, so an attribution finer than that is one no
selector could spend. A worker accumulates and writes once at teardown, under a
lock on the index, so parallel workers do not overwrite each other. A spec whose
test failed, timed out or was interrupted is recorded as incomplete — its
crossings still count, and it can never justify skipping itself later. So is a
spec the run did not reach whole: `--grep`, `--last-failed`, a line number or
`.only` left a test of it out, `--project` left out a project in which the
record holds tests of it, or may hold them because only `createVariance` recorded
it and names no test, or `--max-failures` stopped the run first. So is a spec with a
test that passed and recorded nothing, because its worker process died before it
wrote, or because the test used neither this package's `test` nor
`createVariance`. The tests that finished replace what they recorded before, and
the others keep theirs. The next selection runs the whole spec, which records it
whole again. A spec that a project stopped taking runs every time while the
record holds tests of it in that project. A skipped test leaves the file whole: it covered nothing, and where
the source decides the skip, every way it ends edits either the spec file or a
module the file already reaches, both of which select it anyway. A skip the
environment decides, such as `test.skip(!process.env.FEATURE)`, can end with no
edit, and nothing selects the spec then. What the test entered in a run that did
not skip it is no longer in the record. The same holds for a test declared only
under such a variable, and for a test that passed on a page with no collector,
such as a build without `testSelectionProbes()`.

Your specs do not have to ask for `variance` to be recorded. A spec that
destructures only `page` is recorded the same way, because recording reads the
test's browser context rather than a fixture. It reads after every `afterEach`
and before the context closes, from every frame of every page the test opened.
That covers a story running inside Storybook's `#storybook-preview-iframe`, a
second tab opened with `context.newPage()`, and a window the application opened
itself, by a link or by `window.open`. A document the test replaced by a
second `goto`, a `reload()` or a link hands what it executed to the next
document of the same origin in its frame, through that frame's session storage,
and the next read takes it. A document no later one took over is lost: one
replaced by another origin's, a frame the application removed, or a page that
closed or crashed. What it executed after its last read is lost with it, so the
spec is recorded as incomplete and the next selection runs it. A spec
[cut statement by statement](#record-which-spec-line-reached-each-region) is
also read before each statement, so what is lost is only what the document did
during the statement that replaced it.
`pushState` and hash changes keep the same document and lose nothing. A context
the spec creates for itself with `browser.newContext()` is not read: open pages
from the test's own `context`, or hand one to `createVariance`.
[`cases/playwright-storybook-case`](https://github.com/Variance-Authority/variance-authority/blob/main/cases/playwright-storybook-case/README.md)
runs a frame, a second tab, a second `goto` and a reload against a built
Storybook.

### Fold what the workers recorded

Playwright runs specs in worker processes, and the execution index is one file
that is merged rather than appended to. A worker that merges for itself knows
only its own tests, so a spec whose tests ran in several workers, or that has a
skipped test, that two projects run, or that records through `createVariance`
and not through this package's `test`, is recorded incomplete and runs every
time.

So add the reporter. The workers stage what they recorded and it folds once, at
the end of the run:

```ts
// playwright.config.ts
export default defineConfig({
  reporter: [['list'], ['@variance-authority/playwright-test/reporter']],
  use: { varianceExecution: true },
});
```

It is worth installing for a single-worker run too: a worker that finds no
staging directory merges for itself and prints that on stderr, and one that does
contribute costs a file write it would have spent on the merge anyway.

The reporter takes the same values the fixture was given, and they have to
match — the workers stage crossings recorded against one root, and a mismatch
is not an error anybody sees but a record written under paths no later run will
look up. `withTestSelection` is the way to set them
once: it sets `varianceExecution` on the configuration and on each of its
projects, and adds the reporter with the same values.

```ts
// playwright.config.ts
import { defineConfig, devices } from '@playwright/test';
import { withTestSelection } from '@variance-authority/playwright-test';

export default defineConfig(
  withTestSelection(
    { projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }] },
    { preconditions: ['tsconfig.json'] },
  ),
);
```

Every project is given the recording, because a project is another run of the
same specs and one the wrapper skipped would drive the page without draining
it. The reporter is added once, at the top, because Playwright folds once and
ignores a project's reporters. Your own reporters keep their order, and a
configuration that named none keeps Playwright's default rather than losing it
to an array of one.

| Option | Purpose | Default |
| --- | --- | --- |
| `root` | A directory in the repository. Recorded paths are relative to the checkout that contains it. | The cwd. |
| `cacheRoot` | Where the coverage layers live. | [The cache](https://variance-authority.dev/docs/cache). |
| `suite` | The suite this run is, as the root `variance.config.json` declares it under `suites`. Required once several are declared; the only one when one is. Cannot be combined with `coverageFile`. | None. |
| `coverageFile` | The coverage index this run merges into. A relative path is read from `root`. | The repository-keyed file in the cache. |
| `mode` | The probe recipe, matching the `mode` given to `testSelectionProbes()`. | `presence` |
| `preconditions` | Files whose contents are a precondition of every observation this run records, such as compiler settings. A change to one runs every test of the run. | None. |
| `cadence` | Whether each spec is cut statement by statement, so a case records which of its lines reached each region. Read by `withTestSelection`. | `true` |

`mode` has to be the same answer everywhere one coverage index is written:
a snapshot names the recipe its ordinals were cut by, and a merge discards a
layer cut by another one, so a build probing under `entries` and a reporter
folding under `presence` would each wipe the other every run.

Every run writes the execution index into the coverage index, as a section of
the same file, so both travel together. The index
answers *which tests walk this branch* — the question `variance covering` and
`@variance-authority/distill` answer — and it is a row per test per region.
Selection does not read it: a spec file is the smallest thing
Playwright can be asked to run, and the file-level record already names that.
What a declared head executed is joined to the test that sent the request, so a
branch that only ever ran in a service still names its test.

### Leave out the specs a change did not reach

Set `VARIANCE_AUTHORITY_SINCE` and the run drops every spec file the record
shows never executed the code the change touched, before Playwright loads one
or places a shard:

```bash
VARIANCE_AUTHORITY_SINCE= npx playwright test
```

```text
variance-authority: selected 4 of 31
```

Set at all, even empty, it selects, and each spec is measured from the commit the
record names. A ref names the base only for a record taken outside a git
checkout. `VARIANCE_AUTHORITY_AT_DISTANCE`
narrows it the same way it does under Vitest and Jest. A spec the selection
keeps runs whole, every test in it, in every project that runs it.

The files are dropped by a pattern `withTestSelection` adds to `testIgnore`,
after your own, and to each project that sets its own `testIgnore`, because
a project's replaces the top level's. Playwright asks it about each file it
finds, so the drop costs one lookup a file. The selection is read in a
`globalSetup` the wrapper puts ahead of yours, so a record it cannot read fails
the run with the reason before any test starts. A selection that drops every
file prints `selected none of M, so none of them runs` and why, and the run passes
rather than failing on Playwright's "No tests found".

A project that others name in `dependencies` or `teardown` runs when a kept spec
needs it, though the change did not reach it, and when the change reached it.
The lines above name each such file left for Playwright to run unselected.
Otherwise it does not run, so a change that reaches no spec behind a sign-in does
not sign in. That holds for a setup file that takes the recording `test`; one in
no record runs every time, like any new spec. Before Playwright 1.62, or with a
`--reporter` that leaves out `@variance-authority/playwright-test/reporter`, it
runs either way.

Three runs do not select, and say so on stderr: watch and UI mode, and
`--list`, which runs no global setup.

### Place a shard by whole files

Under `--shard k/n`, the reporter places the shard by whole spec files, and
Playwright's own split does not run. Playwright splits by test group, and under
`fullyParallel` a group is one test, so one file's tests would run in two
shards and each shard would record part of the file. Each file goes to one
shard, by the time it took on the last recorded run. When the record has no
times, every file is priced the same, so the shards are balanced by file count.
Every shard computes the same placement from
the same record, as [sharding](https://variance-authority.dev/docs/sharding) shows for Vitest and Jest.
A shard that selects needs [the plan's reading](https://variance-authority.dev/docs/sharding#start-only-what-the-change-needs).
Each shard prints one line on stderr before the first test:

```text
variance-authority: shard 1/2 by file count: 2 of 3 files; no times at …/coverage.bin: nothing is recorded there
```

The placement runs on the collected suite, after `--project`, `--grep` and
`.only`. A file that several projects run, or that `repeatEach` repeats, goes
with all its copies to one shard. A setup or teardown project is not placed:
Playwright runs it in every shard that keeps a test that depends on it, and each
of those shards records it, so combining the shards' records refuses its files
as run by two shards. A project none of whose files are in this shard is left
out whole, so its setup does not run for nothing. A shard left no file passes.

Three things decide whether the placement runs:

- **Playwright 1.62 or newer.** Older versions give the reporter no way to see
  the suite before Playwright splits it, so `withTestSelection` refuses a run
  that asks for a shard when the configuration is evaluated, before any test
  starts, whether `--shard` is on the command line or `shard` is in the
  configuration. It exits non-zero with `variance-authority: refusing shard
  k/n: Playwright <version> would split it test by test`, and the version it
  needs. A run with no shard runs as usual.
- **The reporter is in the run.** `--reporter` on the command line replaces
  every reporter your configuration names, this one included, so a sharded run
  whose `--reporter` does not name `@variance-authority/playwright-test/reporter`
  is refused the same way. Name it there too, as in
  `--reporter=dot,@variance-authority/playwright-test/reporter`, or name extra
  reporters in the configuration. A path that resolves to the reporter, as
  Playwright resolves `--reporter` from the working directory, names it too.
  A tool that starts Playwright through its API
  and replaces the reporters is not seen: the shard is then split by
  Playwright, test by test, with no line.
- **`--shard` is on the command line or `shard` in the configuration.** Without
  either, the reporter places nothing, and still [orders the files](#start-the-files-in-a-useful-order).

`PWTEST_SHARD_WEIGHTS` is ignored for placement: Playwright applies the weights
only in its own split, which the placement turns off, and the recorded times
weigh each shard. Playwright still validates the variable as it reads the
command line, and refuses a weight that is not a non-negative number.

A configuration that names `@variance-authority/playwright-test/reporter` in
`reporter` itself, without `withTestSelection`, is not refused below
Playwright 1.62, and Playwright splits its shards test by test.

### Start the files in a useful order

On Playwright 1.62 or newer the reporter also orders each project's spec files,
with or without `--shard`: those at most one import from the change, then those
two imports away, then the rest, the longest recorded first in each. Run
`variance index --fast-index` before the tests, because the distances come from the source
index; without one the longest go first, and the run says so. [What order a shard starts its files in](https://variance-authority.dev/docs/sharding#what-order-a-shard-starts-its-files-in)
gives the whole rule, and the run prints which order it took. Files that share
worker options start together, so the rule holds within each such set. The order of projects, of the tests in a file and of setup
and teardown projects is Playwright's. With no recorded times, or under
`--shuffle`, so is the order of the files. A test that failed last time does not
go first: Playwright tells a reporter nothing about the last run, and
`--last-failed` runs those tests alone.

### Record which spec line reached each region

A case's crossings name the regions its test reached, not the statement that
reached each one. Under `withTestSelection` every case also records, for each
region, the line of the spec whose statement first reached it: the
[lines Sense records](https://variance-authority.dev/reference/packages/sense#record-which-test-line-reached-a-region)
under every other runner, read by the same answers.

`withTestSelection` adds a Babel plugin to the compile every spec goes through:
under `babelPlugins` below Playwright 1.63, and through the
`PW_TEST_SOURCE_TRANSFORM` and `PW_TEST_SOURCE_TRANSFORM_SCOPE` environment
variables from 1.63, which it sets for the run. Playwright takes one transform
there, so a value of your own stops the run with an error: unset it, or pass
`cadence: false` to keep it and record no spec lines.

The plugin puts an awaited call in front of each
statement of an async test or hook body, and the call drains every frame of
every page the test opened before the statement runs. What a drain finds is
charged to the statement before it, and what the teardown drain finds to the
last one. The page runs on its own clock, so a region it enters while a later
statement runs is charged to that later statement: a request `click` started
and the page answered during the next `expect` lands on the `expect`. A body
declared in another file, such as a page object's method, is not waited on, and
what it reached is charged to the spec statement that called it. A statement
in a hook is recorded as a hook's line, as the Node runners record it. Lines keep
their numbers and Babel's map names the file as you wrote it, so an inline
aria snapshot lands where you wrote it.

Each statement waits at most a second for its drain. One held up longer by the
page, as an open `alert` holds every evaluation until the test answers it, lets
the statement go on, and from there the case's regions are recorded without a
line. Its crossings are recorded either way, unless the page still holds the
drain when the test ends: the teardown drain would wait on it too, so it is
skipped and the case is recorded incomplete, which the next selection runs. A
drain is not a step, so the report, the trace and the inspector show none of
them, and a wait shows in the trace only as a gap of up to a second before the
statement.

The plugin requires Sense's compiled `dist/`, and Playwright compiles every
file outside `node_modules` it loads as CommonJS, which a workspace-linked
Sense is not. So `withTestSelection` also adds that directory to
`build.external`, after any globs your configuration already lists there.

Over a probed Storybook build, seven specs across two workers, the lines add
224 bytes to a 9,296-byte record, 2.4%, and over seven runs the suite took
2.22–2.32 s with the cut and 2.25–2.36 s without it. On a synthetic suite of 40
tests of 20 statements each, every click entering five of 88 regions, they add
4.7 KB to a record of 24.8 KB without them, 18.9%: that record holds nothing
but lines-dense cases, so the share is the high end. Over three runs with one
worker, it took 18.6–18.7 s with the cut and 18.7–19.9 s without it.

What a document reached before a statement replaced it is charged to that
statement, as what the next document did is: the next read takes both.

Pass `cadence: false` to compile your specs as Playwright would and write no
lines.

With `VARIANCE_AUTHORITY_STORY=1`, each case also writes a [test
story](https://variance-authority.dev/docs/test-stories): the code its pages
ran, in order, each stretch opened by the spec line whose statement ran it.
It needs nothing beyond what this section sets up. Name one spec and `-g` the
test, as you would record any story.

### Record which page paths a case visited

Under `withTestSelection` every case also records the paths its pages were on,
in the order it visited them, and the regions that ran while the page was on
each. A document load is a visit, and so is a `pushState` or a `replaceState`
that changes the path. A reload is not a second visit. `variance story --name
<case>` lists them when no story was recorded for the case:

```text
  page paths in the order visited, with the regions that ran on each
    /
      (no package)
        home  src/shop.js:1-3
    /a
      (no package)
        list  src/shop.js:5-7
```

The paths come from Playwright, which reports every page the browser opens, so
a page that sends the browser on before your spec does anything is listed. Two
kinds of address are not:

- An address the server answers with a redirect. The browser never opens it.
- An address a new window leaves before Playwright reports the window. The list
  starts at the address the window has then.

The code comes from the page, which notes when its path changes, so code after
a `pushState` is on the new path even when one spec statement spans both. A
path is listed with no code under it when its page has no collector, or when
the page leaves for another origin before the next spec statement and takes its
code with it.

Code is listed under `no page path known` when the record cannot place it on
one visit: code a server or a frame inside the page ran, and code that ran while the page went back and
forth between two paths within one spec statement. In a browser without the
Navigation API, so is the code of a statement during which the path changed,
unless it also ran on a path the record knows.

A region is listed on the path it was entered on. A function that changes the
path and goes on is under the path it started on, and what it calls afterwards
is under the new one. A page that several cases share starts each case on the
path the case before left it on.

The path is the one in the address bar while the code ran. A router that
renders the next page before it changes the address, as the Next.js App Router
does, runs that page's first render on the path it is leaving, so its
components are listed under both.

A path segment is kept as observed, so an id or a token your application puts
in a path, as in `/reset/8f3a…`, is in the record. The origin, the query and
the hash are never kept, and a change of only those is no visit. The path of a
frame inside the page is not recorded.

A path is what the case did, not a route: `/orders/1` and `/orders/2` are two
paths, and no answer selects tests by them. A retried case keeps the paths of
the last attempt that opened a browser context, and code that only an earlier
attempt ran is under `no page path known`. A case whose pages had no `http` address says `no page path visited`.

### Record which endpoints a case asked

Under `withTestSelection` every case also records each endpoint its pages asked
by `fetch` or `XMLHttpRequest` at the application's own origin, the one in the
address bar, and who answered. `variance story --name <case>` lists them when no
story was recorded for the case:

```text
  endpoints of its own origin in the order first asked, with who answered
    GET /api/cart    mocked by the test
    GET /api/price   answered by the server
    POST /api/price  answered by the server
```

- `mocked by the test`: the test gave the page its answer, as a `page.route`
  that fulfils the request does. A route that asks the server itself with
  `route.fetch()` and fulfils the request with that answer reads the same.
- `cached by the browser`: the browser had the answer already and asked nobody.
  Playwright turns the browser's cache off in a case that sets any route.
- `answered by the server`: the answer came over the network.
- `not known`: the request failed or was cut off, or the answer to a `GET` or
  `HEAD` was not whole when the page left or the case ended; a service worker answered it; or the answer has no
  server address and is a redirect, or came in a browser other than Chromium.
  So a case run in WebKit or Firefox never says `mocked by the test`.

An endpoint asked many times is one line for each who answered it. Where one
request sends the page on to another address, both are listed.

A request to any other origin is not listed, so an application whose API is on
an origin of its own lists none of it. Neither is a WebSocket, a beacon, a
document, an asset, a `fetch` the page had preloaded with `<link>` in Chromium, or a request a service worker made by itself.

The path is kept as the page asked for it, so an id or a token in it is in the
record. The origin, the query, the hash, the headers and the body are never
kept. The list names no server handler, and no answer selects tests by it. A
retried case keeps the endpoints of the last attempt that opened a browser
context, and none where that attempt asked nothing.

### Keep what each test looked at

Extend your `test` with `varianceFixtures`, then with `eyesFixtures` from
[`@variance-authority/eyes/playwright`](https://variance-authority.dev/reference/packages/eyes),
and the record also keeps each test's Eyes journal: which elements it queried,
operated and read, and the React component behind each one.

The journal is kept under the same case id as the test's crossings, and under
its attempt, `testInfo.retry + 1`, so a retried test keeps both.
`variance distill --test '<case id>'` reads the two together.

`varianceFixtures` alone keeps how each attempt of every test ended, one attempt
for a test run once: Playwright's outcome, its `testInfo.status` read against its
`testInfo.expectedStatus`, so a `test.fail()` test whose body threw passed; its
`testInfo.duration`; and, when it did not pass, the error's
message and its frame inside the checkout. A test that failed and passed on the
retry is a pass in Playwright's report and two attempts in the record, and
`variance ask retried-tests` lists it. Each repeat of `repeatEach` is a test of
its own in the record, with its own attempts. A worker that dies under an
attempt leaves no row for it.

An attempt's status is the one Playwright held when the fixture from
`varianceFixtures` was torn down. A failure in `afterAll`, or in a fixture torn
down after that one, is not in the attempt's row: a test that only such a
failure sent to a retry reads as passed twice, and `variance ask retried-tests`
does not list it.

### Declare what a test checks

A test that passes says only that nothing it ran failed. When a test is there to
check one thing, name the check: annotate the test with `variance:check` and the
check's id, and run the check as a step titled with that id.

```ts
test('submits the form', {
  annotation: { type: 'variance:check', description: 'create-event/submitted-title' },
}, async ({ page }) => {
  await page.getByRole('button', { name: 'Create' }).click();
  await test.step('create-event/submitted-title', async () => {
    await expect(page.getByRole('heading')).toHaveText('Launch');
  });
});
```

The reporter records which declared checks each attempt entered, and the scope
the run covered: the projects it collected, the `grep` and `grep-invert` of each
project and of the command line, the shard, and how many spec files a test
selection skipped. `variance ask not-run` names each check
an attempt passed without entering:

```text
Declared checks not executed:
  expected check create-event/submitted-title did not execute in case create event > submits the form (tests/create-event.spec.ts:42, project chromium), which passed
0 declared check(s) entered.
Scope: project chromium; a case outside it was not asked about.
```

A test that branches past its check, returns before it, or skips its step with
`test.step.skip`, passes and is named here. A case outside the scope was not
asked about and is not named. A run interrupted, stopped by `globalTimeout` or
killed outright before Playwright ended it reads as incomplete and names no
check, because the attempts it cut short could not reach theirs. A test's files
and line filters on the command line are not in the scope.

### Read what a snapshot was taken under

A snapshot taken with `variance(locator)` names the case it was taken in: the
spec file, the declaration path and `testInfo.testId`, the case id the record
keeps. It also carries the preconditions the case had recorded with
[`variancePrecondition`](https://variance-authority.dev/reference/packages/sense#record-the-state-each-test-ran-under) by then,
each with the `file:line` of the call that recorded it. A call after the
snapshot is on the case's row and not on the snapshot.

```text
receipt--ff-on: taken in tests/checkout.spec.ts > mocked > photographs the receipt, ran under flag=ff-on (tests/checkout.spec.ts:40), network=mocked (tests/checkout.spec.ts:27)
```

The observation carries the case as `case`. The line after the subject closes a
failing `toBeUnchanged` message, and the whole line is a `variance` annotation
in Playwright's report under the test, passing or not. Without
`varianceExecution` nothing records them: no annotation is added, and a failing
message reads *preconditions unmeasured* rather than *no preconditions recorded*.

### Optional fixture composition

| Fixture | Purpose | Default |
| --- | --- | --- |
| `varianceBaselines` | Directory of durable baselines. | `.variance/baselines` |
| `varianceBaselinePath` | Where each baseline goes under `varianceBaselines`, as a template. `{title}` is the `describe` titles, `{name}` the test's title or the `subjectId` after its last `/`, `{file}` and `{dir}` the spec file, `{project}` the Playwright project's `name`. `createVariance` and `observe` take the same template as `baselinePath`. | `{title}/{name}-{engine}` |
| `varianceRenderer` | Renderer this test's page is painted by. | The worker's renderer for the engine, timezone and locale the page runs in, from `varianceRenderers`. |
| `varianceRenderers` | Renderers one Playwright worker holds, one per engine, timezone and locale its pages ran in. | Playwright renderers launched on first use and closed by the fixture. |
| `timezoneId` | Playwright's own option, the timezone the test's page opens in. | `UTC` when neither your config nor `test.use` sets one, rather than your machine's, so your laptop and CI read a page under one key. A value you set is used as it is. Playwright Test already opens the page in `en-US` when you set no `locale`. The default reaches every test that uses these fixtures, including one that never calls `variance`, so its own date assertions read `UTC`. |
| `varianceStore` | Baseline and render-cache implementation. | Durable directory store using `varianceBaselines`, whose render cache is `renders/` in [the cache](https://variance-authority.dev/docs/cache), pruned once in each worker. |
| `varianceBundle` | Page agent installed before application code runs. | The package's bundled agent. |
| `varianceStabilize` | The tricks set on the test's `page` before the test body runs, by id. | `undefined`, which is the standard collection recipe: `reduced-motion` and `freeze-clock` are set. Name a list without `freeze-clock` when your test sets `page.clock` itself, or waits on a debounce or throttle that times itself with `Date.now()`, such as lodash's `debounce`: under a fixed `Date` no time passes for it and it never fires. An observation's own `stabilize` cannot undo what was set before the page loaded. |
| `varianceNow` | The instant `freeze-clock` fixes `Date` at. | `2024-06-15T12:00:00.000Z`. An ISO 8601 instant with its zone; anything else fails the test before its body runs. |
| `varianceExecution` | Record what each spec executed, for the next run's selection. | `false`. Accepts `true` or `{ root, cacheRoot, suite, coverageFile, heads, origin }`, and is set like any Playwright option: `use: { varianceExecution: true }`. |
| `varianceEvents` | Whether services behind the page announce, and where the driver leaves its return address. | `{}`. Accepts `heads` (the services that report for themselves, described below) and `origin`. The browser half needs neither. |
| `varianceWire` | The worker's end of the loopback listener the page and any reporting service answer on. | A listener on an ephemeral port, opened and closed by the fixture. |
| `varianceVantage` | Where this worker reports what it is doing, for a process watching the run. | Whatever `VARIANCE_AUTHORITY_VANTAGE` names, and `undefined` when nothing does. |

### Recording what a service executed

The fixture above records the page. A suite that drives its application through
that application's own API executes product source in a second process, and
nothing in the page records it — so a change to a route handler runs every
spec forever, no matter how well the browser half is watched.

A **head** is a service that reports its own crossings. `heads` names them. Each
one runs `collectJourneys()` from `@variance-authority/sense/journey` under the
name `heads` lists for it, and one environment block is the whole of the
configuration on that side:

```ts
// playwright.config.ts
export default {
  use: {
    baseURL: 'http://localhost:3000',
    varianceExecution: { heads: ['api'] },
  },
  webServer: {
    command: 'node ./server.js',
    url: 'http://localhost:3000',
    env: {
      VARIANCE_AUTHORITY_JOURNEYS: '1',
      VARIANCE_AUTHORITY_HEAD: 'api',
    },
  },
};
```

Every test that has a browser context mints one **journey** — an opaque id for one execution of one subject,
one per attempt, because a flake and its retry are two executions a service has
to be able to tell apart. The fixture puts it on every browser context open
during the test before the spec navigates, beside the address this worker is listening on. The browser
attaches both to every request that takes the service's cookies, so nothing in the application is
touched to send them, and the spec file's *name* never leaves the runner.
`VARIANCE_AUTHORITY_JOURNEYS` only marks the service as under a run — any
value will do, because where to report is a fact about the request rather than
about the environment. `origin` overrides the origin the cookies are scoped to
and defaults to the project's `baseURL`. A path in either is ignored, and an address that
does not start with `http://` or `https://` counts as none.

A page that a worker fixture opens while it is set up is shared by the tests of that
worker, so its context never carries a test's journey. It carries one that names no test,
and what the page asks for, whichever test is running, counts for every spec that worker
ran. Every other context carries that journey while no test runs, and while a worker fixture
is set up or torn down, so what a `beforeAll`, an `afterAll` or a worker fixture asks for
counts for every spec too. A value that a worker fixture or a module looks up later, when a
test first asks for it, counts for that test alone: look it up in a worker fixture's setup
instead. A spec whose test or hook runs while a page another spec opened is still open is
recorded as incomplete and runs next time, so close what a spec opens.
So is a spec whose hook opens a page in a worker where none of its tests does.
When two workers run one spec, as two projects do, and in one of them a service named in
`heads` reports nothing or there is no `baseURL`, a spec that opened a page in that one is
recorded as incomplete, whatever the other recorded.
The `request` fixture carries no journey, because a state you save from it would
hold one. The service cannot say when it is done with such a call, so a spec that
makes one, in a test or a hook, is recorded as incomplete and runs every time. So is
every spec of the worker when a worker fixture makes one. This holds for a call to any
address, a service you do not record included. No journey is on the context
while your code calls `storageState()` or `cookies()`, so a saved state holds only your suite's own
cookies. A request the page sends to the service during such a call may leave
without the journey: the spec is then recorded as incomplete and runs next time. So is a spec
whose page opens a WebSocket to the service at any time after such a call, or is still opening
one when it starts, because nothing says which cookies a WebSocket took along. A WebSocket to
the service from a page of another host or scheme, or from one that shows a frame of another,
counts the same, and so does one from a page you wrote with `page.setContent()`. On a page
with a service worker it always is, because the worker's own requests may not be heard.

A request that leaves for the host of your `baseURL`, or of `origin` where you set it, on any
port, without the cookies makes the spec incomplete, and it runs every time. `credentials:
'omit'` leaves them behind, and so does a plain `fetch` from a page on another port: send it
with `credentials: 'include'`. One the test answers with `route.fulfill()` or the browser
answers from its cache does not count, unless it sent no cookies and the answer is a redirect.
A call of `page.request`, `context.request` or `route.fetch()` to the service that sets its own
`Cookie` header counts too, because Playwright then sends no other cookie: put yours on the
context with `context.addCookies()` instead. The same holds for a context opened with a `Cookie`
in its `extraHTTPHeaders`. Setting one with `context.setExtraHTTPHeaders()` makes every spec of
the worker incomplete.

When a worker ends, the run prints each spec it recorded as incomplete for a lost journey, and why:

```text
variance-authority: tests/cart.spec.ts is recorded as incomplete and runs next time: a request to http://localhost:3000/api/price left without the journey, or nothing says that it carried it
```

A request to that host that nobody can judge counts too, in a spec that asks for `events` as
well:

- a long poll still unanswered when its page closes, one a navigation cancels, or one that cannot connect
- one a service worker answers, and in Chromium the script of a service worker or a `SharedWorker`
- one that `route.abort()` ends: in Chromium only when it left its cookies behind, in WebKit always
- a redirect the browser answers from its cache, and in WebKit any redirect
- in WebKit, every request the page lets through to the service while it has any `page.route`

Playwright does not announce every request, so a spec can be skipped over the lines one of these
ran: the `OPTIONS` request a browser sends before some requests to another port, a `fetch` with
`keepalive` in Chromium as the page unloads, and what a `SharedWorker` asks for. Send the last
two with cookies, and not while your code calls `storageState()` or `cookies()`, and cover what an `OPTIONS` request runs in a test that calls the handler
itself.

A request to another host does not count, and carries no journey, also when a service `heads`
names answers it: the spec can then be skipped when the lines it ran there change. `localhost`
and `127.0.0.1` are two hosts, so ask for the service by the one your `baseURL` has.

`document.cookie` in the page does show both cookies. An application that drops
every cookie, at logout for example, drops these too, and its spec is also recorded as
incomplete, or every spec of the worker when it happens while no test runs. So is a spec
that calls `context.request` while it reads the same context's cookies. A call your spec
makes with Node's own `fetch` carries no journey, and nothing records it.

If you have an automatic worker fixture that asks the service for something, add it after
`varianceFixtures`. One set up before them can still ask for something after recording ends.
When it opened a page or a `request` context before recording started, every spec of that
worker is recorded as incomplete and runs each time. What it opens for the first time
in its own teardown is not noticed, and a spec can then be skipped over it. The same is true
when its teardown waits for work a test left the service doing: that work is not recorded.

Nothing is written by the service. Its accounts are acknowledged over the same
listener the announcements below use, under the same journey, and the run's only
artifact is the coverage index this worker merges into at teardown.

A handler's work can outlast its response: a streamed body, a write behind, a
log flushed after `end()`. The head reports that a request opened before the
handler runs, so at teardown the worker waits up to five seconds for every
opened request to report. One still open at that point retires the run the same
way a silent head does, and the reason names the head.

The worker does not wait for work the handler starts and does not return. That
work is recorded under the test that asked for it while the worker is still
running, and is not recorded after the worker has ended. A test that waits for
work that a test in another file, in the same worker or not, or in another worker
started can be skipped when that work's code changes. Start the work in the test
that waits for it. This reaches a spec that names only `page` too: when its page
reports nothing itself, it runs every time without `heads`, and can be skipped with
them. See
[what no record shows](https://variance-authority.dev/docs/selection-safety#what-no-record-shows).

Nothing above happens when `heads` is empty, which is the default and the
ordinary case. A suite driving one application has one instrumented process, and
nothing can be missing from it.

**Naming a head is a promise, and a promise this checks.** The extra setup is
extra: it can be left out of one CI job, the service can fail to start, and a
service built without probes looks exactly like a service that executed nothing.
So a declared head that reports nothing all run — or one reporting a different
probe recipe than the driver records — retires **every** observation the run
made, page included. The crossings are still written; what they lose is the
right to justify a skip, and the next `--since` runs the whole suite and prints
the reason. A run half of whose evidence never arrived narrows nothing, because
a spec skipped on the report of a service that was not recording is the one
failure this category cannot detect afterwards.

## Wait for a decision, not for a repaint

`events` is the driver half of `@variance-authority/event`. Where `variance`
reads what the screen looks like, this answers *when the code decided*, which is
the question a screen cannot answer at all for the branch that draws nothing:
**the modal is not shown** and **the modal is not shown yet** look identical, and
waiting longer never separates them.

The application announces at the decision:

```ts
import { vae } from '@variance-authority/event';

declare function shouldUpsell(): Promise<boolean>;
declare function setUpsell(open: boolean): void;

export async function decideUpsell(): Promise<void> {
  const show = await shouldUpsell();
  vae('checkout', 'upsell-modal', 'decided');
  if (show) setUpsell(true);
}
```

The spec names the same three coordinates back, and then asserts the screen once:

```ts
import { test, expect } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const suite = test.extend(varianceFixtures);

suite('the upsell stays away', async ({ page, events }) => {
  await page.goto('/checkout');
  await events.happened('checkout', 'upsell-modal', 'decided');
  await expect(page.getByRole('dialog')).toBeHidden({ timeout: 0 });
});
```

Nothing configures the browser half and nothing builds for it. The fixture
evaluates the listener before navigation and takes what the page announces; a
test that never destructures `events` sets none of it up. A wait also settles
against announcements already heard, so one written a line too late still
resolves rather than hanging.

`events` is an `EventLog`: `happened` waits for coordinates in any phase,
`finished` waits for the end of a process `vaStart` opened, `saw` checks without
waiting, `seen` is everything in arrival order, and `pending` is what started
and never ended. A wait that does not settle prints what the run did announce,
in order, or prints that nothing was announced at all — which is a setup fact,
not a product defect, and is worded as one.

### Hearing a service announce

A process behind the page answers several tests at once, so an announcement
leaving it has to name the execution it belonged to; otherwise one test's wait is
settled by another test's decision. That id is the same journey the recording
above puts on the browser context, and the fixture mints one for events when
nothing else has.

The service runs `collectEvents()` from `@variance-authority/event/collect`, and
one environment block, which both ends read, puts heads in play:

```ts
// playwright.config.ts
export default {
  use: { baseURL: 'http://localhost:3000' },
  webServer: {
    command: 'node ./server.js',
    url: 'http://localhost:3000',
    env: {
      VARIANCE_AUTHORITY_EVENTS: '1',
      VARIANCE_AUTHORITY_HEAD: 'api',
    },
  },
};
```

Nothing is written down and no path is agreed. The worker listens on a loopback
port it was given, and the cookie beside the journey carries that address into
whatever the page talks to, so a head answers the execution it is serving as it
serves it.

It is one listener for both instruments. Announcements and coverage accounts are
two records of the same execution, so they arrive over one connection
([`@variance-authority/wire`](https://variance-authority.dev/reference/packages/wire)) under one journey, and this end
reads only which of the two sent it. A page reports through a function the
worker exposed and a service reports through a socket; nothing below routes on
which, which is why a server the suite starts in-process needs no configuration
at all.

`heads` overrides whether services are expected — it defaults to whether
`VARIANCE_AUTHORITY_EVENTS` is set, which is how the service is configured — and
`origin` overrides the origin both cookies are scoped to, defaulting to the
project's `baseURL`.

The extra setup is extra, and its absence is quiet: with nothing configured, the
page still answers and services are simply silent. An announcement that arrives
for an execution no test here owns is counted and named in the failure rather
than handed to whichever test was nearby.

### Matcher integration

`toBeUnchanged` reads the same verdict as a matcher rather than an assertion; it
takes an `Observation`, not a `Locator`. Both it and `assertUnchanged` accept
`UnchangedOptions`, whose `source` field is a `SourceIndex` resolving components
to `file:line` when the observation was made without one.

```ts
// the suite's own expect, in the suite's own extension module
import { expect as base } from '@playwright/test';
import { observe, varianceMatchers } from '@variance-authority/playwright-test';

export const expect = base.extend(varianceMatchers);

// …then, in a test:
declare const observation: Awaited<ReturnType<typeof observe>>;
expect(observation).toBeUnchanged();
```

`varianceFixtures` and `varianceMatchers` are exported as unbound pieces for a
suite that already owns a shared Playwright extension module. Compose them into
that module's existing `test` and `expect`; this package never exports either
symbol. Override the worker fixtures only when the suite deliberately supplies
another renderer, store, or agent bundle. The public types are
`VarianceWorkerFixtures`, `VarianceFixtures`, `VarianceOptions`,
`VarianceEventFixtures`, `VarianceEventWorkerFixtures`,
`VarianceEventsOptions`, `VarianceVantageFixtures`, and
`VarianceVantageWorkerFixtures`.

The package also exports `bundlePageAgent`, `acquireFrom`, `acquire`, `AGENT`,
and `AGENT_VERSION` for authors building a custom Playwright fixture or a
collector. Evaluate the script `bundlePageAgent()` returns in the page, then
`acquireFrom(page, locator, request)` reads the element. Ordinary test suites should use `observe` or `createVariance`; the low-level exports do not
create a renderer, store, or acceptance lifecycle on their own.

## Watch the run from outside it

Everything above is spent inside the worker: a wait settles, the test continues,
and what it heard is discarded. That is right for a wait and useless to anybody —
a person or an agent — trying to understand a suite that is *still going*.

`varianceVantageFixtures` reports the run to a watching process, and
`varianceFixtures` already includes it. Extend the `test` your specs import with
one of those fixtures. Start the watcher first, then use the address it prints:

```bash
VARIANCE_AUTHORITY_VANTAGE=http://127.0.0.1:54321 npx playwright test
```

The variable routes the installed fixture to that listener; it does not install
the fixture or start the watcher.

With it unset, nothing happens and the run pays one environment read per worker
— the same bargain the heads make above. With it set, the watcher receives each
test as it opens, each announcement as it is recorded rather than at teardown,
the listener's remarks, and how each test ended. The process on the other end is
[`@variance-authority/vantage`](https://variance-authority.dev/reference/packages/vantage),
on the same connection the announcements already use, and none of it is written
down.

The lifecycle half is automatic, so a listing has no holes: a test that
destructures nothing still opens and closes, and a suite that takes no
screenshot reports exactly what one that does reports. What it adds beyond that
comes from the fixtures a test did take — the announcements are the `events`
fixture's.

The watcher an agent talks to is [`@variance-authority/mcp`](https://variance-authority.dev/reference/packages/mcp),
started with `variance-authority-mcp --watch`. It prints the line above with its
own address in it, then answers which tests are running, and what the one that
is hanging has heard so far.

### Stop a test where you want to look at it

The `variance` fixture has two more calls, for when you want a watcher to
see a particular moment rather than the whole run:

```ts
import { test } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const suite = test.extend(varianceFixtures);

suite('the cart settles', async ({ page, variance }) => {
  await page.getByRole('button', { name: 'Add' }).click();
  variance.snapshot('one item in');

  await page.getByRole('button', { name: 'Checkout' }).click();
  await variance.observe('before the card form appears');

  await variance(page.getByTestId('cart'));
});
```

`snapshot` sends what is here now and keeps going. `observe` sends it and then
pauses the test where it is — the page still up, the network still whatever it
was — until an agent that has looked around calls `variance_continue`. Neither
takes a line number: both read their own.

Leave them in. With `VARIANCE_AUTHORITY_VANTAGE` unset, `observe` returns
immediately and `snapshot` sends nothing, so a spec that has them runs straight
through in CI — which is what separates them from the `debugger;` and `.only`
they stand in for. While a test is standing still, the runner's clock is
stopped, and when it goes on it has exactly the time it had before.

Outside this package's own fixture, `varianceDesk(vantage, testId, options)`
takes the same two calls anywhere a watcher connection and a test id can be had.
Its `reprieve` option is how the stopped clock above is installed — called when a
wait begins, and what it answers is called when the wait ends — and
`runnerReprieve(testInfo)` is the Playwright spelling of it. A host with no clock
passes neither.

They work anywhere the test is awaiting, not only in the test body: a helper the
test awaits, or a `page.route` handler it awaits, stops just the same. A call in
a frame nobody awaits — an effect, a render body — cannot stop anything, and
does not.

## Loading and Suspense boundaries

Before the subtree is acquired, the integration waits for every React Suspense
boundary under the locator to **settle** — stop showing its fallback. This runs
first, ahead of stabilization, because content that arrives late brings its own
images and fonts.

A subtree still showing a fallback when `suspenseTimeoutMs` runs out throws,
naming the open boundaries and the components that wrote them.

Pass `loading: true` when the fallback itself is the subject you want to
review:

```ts
import { test } from '@playwright/test';
import { assertUnchanged, observe } from '@variance-authority/playwright-test';

test('the cart is reviewed while it loads', async ({ page }, testInfo) => {
  await page.goto('https://example.test/cart');

  const observation = await observe(page, page.getByTestId('cart'), testInfo, {
    subjectId: 'cart/loading',
    loading: true,
  });

  assertUnchanged(observation);
});
```

`loading` is a **declared** state, checked against what actually happened: a
subtree declared as a loading capture that turns out to have **settled** by
the time it is read throws as well.

## Read and act on failures

- **`new`** means there is no baseline for the subject. Check the id and
  directory first. [Review the first capture](#establish-the-first-baseline)
  if the state is intentional.
- **`changed` with a moved identity first:** the baseline was painted under
  another renderer identity. Align browser, platform, scale, and asserted fonts
  instead of accepting the wall of changes.
- **Changed regions name components but no files:** the engine could not be
  queried — this is WebKit, Firefox, or a component that did not render. Pass a
  `SourceIndex` as `source` to `observe`, `session.observe`, or
  `assertUnchanged`.
- **“variance needs a viewport and this page has none”:** the Playwright page
  uses a null viewport. Configure a fixed viewport so two runs have a declared
  size.
- **The message lists a large container first:** it is ordered by changed area,
  and the message names that ordering. Area measures displacement, not blame: a
  container that merely reflowed outranks the component that was edited.
- **“was still waiting when it was read”:** the named Suspense boundary never
  resolved. Fix what it awaits, or pass `loading: true` if the fallback is what
  you intend to review.
- **The page agent is missing:** use `observe`, `createVariance`, or compose
  `varianceFixtures`; avoid replacing the bundle unless the custom bundle is
  installed in both the current document and future navigations.

## Boundaries

This package does not merge Playwright shards into one report: each shard
writes its own result set. Combine the shards' records with
`variance journeys combine`, from `@variance-authority/cli`.

Use a different package when a Playwright test isn't the right place to start:
for a Storybook inventory use `@variance-authority/storybook-collector`; for a
map of served pages use `@variance-authority/route-collector`; for two
documents already in hand, or a custom renderer and store composition, use
`@variance-authority/observe`; for browserless Jest or Vitest acquisition
followed by a later renderer, use `@variance-authority/unit-test`.

---

**[@variance-authority/playwright-test](https://variance-authority.dev/reference/packages/playwright-test)** is part of [Variance Authority](https://variance-authority.dev) — [documentation](https://variance-authority.dev/docs) · [GitHub](https://github.com/Variance-Authority/variance-authority/tree/main/packages/playwright-test) · MIT
