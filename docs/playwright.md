# Playwright

[Variance Authority](README.md) records, for each Playwright test, which lines
of your application its pages ran: [test-level
coverage](test-level-coverage.md), kept per test rather than merged into one
report. One wrap around your `playwright.config.ts` writes it, over an
application built with probes in it. From that record a run leaves out the spec
files your change did not reach, a [test story](test-stories.md) shows the code
one test's pages ran in order, and visual review compares what a test's page
shows with approved images, on your machine and in CI with no hosted service.
This page takes each in turn under Playwright: what it gives, what it needs
beyond the wrap, and what Playwright does not get.

## Record which tests ran each line

Install the package, and the CLI that reads the selection, and wrap the
configuration you already have:

```bash
npm install --save-dev @variance-authority/playwright-test @variance-authority/sense @variance-authority/cli
```

```ts
// playwright.config.ts
import { defineConfig, devices } from '@playwright/test';
import { withTestSelection } from '@variance-authority/playwright-test';

export default defineConfig(withTestSelection(
  { projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }] },
  { preconditions: ['tsconfig.json'] },
));
```

Your specs import `test` from a module that extends Playwright's with
`varianceFixtures`, which is where the recording runs:

```ts
// tests/fixtures.ts
import { test as base, expect } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

export const test = base.extend(varianceFixtures);
export { expect };
```

The step a Playwright suite misses is the application. The tests run in one
process and your code runs in the page, so the page has nothing to record until
the build that serves it places probes in your source. Add
`testSelectionProbes()` from `@variance-authority/sense/journal` to the Vite
build the tests drive, or `testSelectionRule()` to an Rspack or webpack build:
[record what a driven page
executed](../packages/sense/README.md#record-what-a-driven-page-executed) and [a
build Rspack or webpack bundles](../packages/sense/README.md#a-build-rspack-or-webpack-bundles)
show both. A page with no probes records nothing, and the run prints why.

Run `npx playwright test` as before. The wrap sets the recording on every
project and adds a reporter that folds what the workers recorded, once, at the
end of the run. Your own reporters keep their order. `--reporter` on the
command line replaces every reporter, the wrap's included, so name
`@variance-authority/playwright-test/reporter` there too. Recording reads every
frame of every page in every context the test makes, the runner's `context` and
one opened with `browser.newContext()`, through `goto`, `reload` and same-origin
links. A Playwright client that does not report the contexts it makes prints
that only the runner's `context` is recorded. Code a server runs for the page
is in another process: name that service as a head, as [recording what a service
executed](../packages/playwright-test/README.md#recording-what-a-service-executed)
sets up, or a change to it runs every spec. [Record what each spec
executed](../packages/playwright-test/README.md#record-what-each-spec-executed)
lists every option of the wrap.

## Run only the tests a change reached

Set `VARIANCE_AUTHORITY_SINCE` on the same command, and the run leaves out every
spec file the record shows never ran the code you changed since the last
recorded run:

```bash
VARIANCE_AUTHORITY_SINCE= npx playwright test
```

```text
variance-authority: selected 4 of 31
```

The wrap adds the files it leaves out to `testIgnore`, after your own and in
each project that sets its own, so Playwright never loads them. A selection
that keeps no file runs none and passes. `VARIANCE_AUTHORITY_AT_DISTANCE=0-1`
keeps only the specs within one import of the change, the loop for each edit
that [run the tests an edit needs](test-an-edit.md) sets up. Watch mode, UI
mode and `--list` do not select. [Leave out the specs a change did not
reach](../packages/playwright-test/README.md#leave-out-the-specs-a-change-did-not-reach)
has the details.

### Skip the cases a change did not reach

Not under Playwright: a kept spec file runs whole, every test in it, in every
project that runs it. Vitest and Jest skip cases; see [skip the cases your edit
did not reach](test-an-edit.md#skip-the-cases-your-edit-did-not-reach).

### Split the run across CI jobs

Under `--shard k/n`, the wrap's reporter places whole spec files on shards by
the time each took on the last recorded run, and Playwright's own split by test
does not run:

```bash
npx playwright test --shard 3/4
```

It needs Playwright 1.62 or newer, and the reporter in the run: the wrap refuses
a sharded run that lacks either, before any test starts. With no recorded times
the shards are balanced by file count. A fresh CI checkout places by time once
your mainline publishes its record to the [share](sharing.md), which [split a
test suite across CI jobs](sharding.md) sets up. A Playwright shard lands its
record over the record it read, so publish only your mainline's shards and keep
a pull request's out of the share, as [start only what the change
needs](sharding.md#start-only-what-the-change-needs) says.

### When a left-out test could still have failed

A spec file is left out only when its last whole run covered none of the code
you changed, and when the record cannot answer, nothing is left out. A spec
whose test failed, timed out or was interrupted is recorded incomplete and runs
next time. So is a spec whose page went to another origin, closed or crashed
before its last read: what that document ran is lost.

The rule holds because Playwright gives each test a new page by default, so
everything the page evaluates for a test is recorded under it. A page you keep
across tests is one module graph for all of them. Work a module does as it
evaluates is then charged to every test the page served, so a change to it runs
all of them. A result the page cached for an earlier test is not recorded for a
later one, and a change to the function behind it can leave the later spec out:
[a result a cache returned](selecting.md#a-result-a-cache-returned) says what
closes it. [What a skipped test promises](selection-safety.md) states the rule
for every runner.

## Read what one test did

Name one spec and one test, and set `VARIANCE_AUTHORITY_STORY=1`:

```bash
VARIANCE_AUTHORITY_STORY=1 npx playwright test tests/cart.spec.ts -g "removes the last item"
npx variance story
```

`variance` is the CLI, `@variance-authority/cli`. The story lists the calls of
your code the test's pages made, in order, with the branches each one took.
Each statement of the spec opens what the page did next, and a navigation or a
reload marks where the next document starts. It needs nothing beyond the
recording above.
[Test stories](test-stories.md) shows how to read one and compare two.

The same record answers questions in [test-level
coverage](test-level-coverage.md) — which tests walk this line, and which spec
statement first ran each region of the page — and [review
coverage](review-coverage.md) turns it into a comment on each pull request
naming the changed functions no test ran.

## Add visual review

A Playwright test already gets the page into the state you want to review, so
visual review is one call in the test body, where the page is right. The call
takes the locator you pass and compares it with its approved image. A changed
region is reported with the component that drew it. Pixels are made one of two
ways:

- **Deferred**, the default: the test hands over the document, and a Chromium
  of Variance Authority's own paints it, so it can be painted again identically
  later.
- **In place**: the browser that runs the test takes the screenshot, when that
  browser's paint is the evidence.

[Add one observation to a Playwright test](start-playwright.md) sets it up, and
[choose where pixels are
made](../packages/playwright-test/README.md#choose-where-pixels-are-made) says
which to choose. Neither needs the wrap above, and `toHaveScreenshot()` stays
where you use it.

## What Playwright does not get

- Skipping tests inside a kept spec file: Playwright runs it whole.
- Selection in watch mode, UI mode or `--list`.
- Shard placement below Playwright 1.62: the wrap refuses the sharded run.

[Supported frameworks](supported-frameworks.md) puts Playwright beside every
other runner.
