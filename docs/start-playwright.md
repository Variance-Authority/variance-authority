# Add one observation to a Playwright test

Keep the navigation, login and waits in your Playwright test. Add a
[Variance Authority](README.md) observation when the page is ready to
compare a single locator with its approved baseline. The test then fails when
the locator's pixels or accessibility tree change, and the failure names what
changed. On a pull request, you accept the change by committing the new
baseline.

If you already have such a test and it reports `new` or `changed`, [review and
update it](#review-accept-and-prove-the-rerun) on your machine, or [on its pull
request](#review-a-change-on-a-pull-request).

## What this adds to a suite that already has `toHaveScreenshot`

The observation compares the captured document, pixels and browser
accessibility tree separately. If the accessibility tree changes while the
pixels stay the same, the result is `changed`. You can inspect the ARIA
snapshots for the same locator on both runs.

When the page supplies a component name, [attribution](attribution.md) can
connect a changed region to that component and its source. The comparison
also reports differences in the browser, platform, scale or fonts that
produced the images.

You can keep your existing `toHaveScreenshot` assertions. They use their own
baselines.

## Before you add the observation

Use Node.js 22.15 or newer and a Playwright test with a viewport set.
Choose a locator around the part of the page you want to review. The test
should reach the same state each time.

Install the helper and Chromium. By default the helper captures the
document under the locator and renders it again in the browser engine the page
is open in, so a project that opens pages in WebKit has `webkit` in place of
`chromium` in the file names below.

```bash
npm install --save-dev @variance-authority/playwright-test @playwright/test
npx playwright install chromium
```

## Observe the state

Keep your existing Playwright imports. In this example, `cart.spec.ts` has
one test. Use your own URL and locators, and put the observation after the
actions and waits that establish the state.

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

`observe` returns an `Observation`. `assertUnchanged` throws unless its verdict
is `unchanged`; you can also read `verdict`, `regions`, `signals`, and
`missingFonts` yourself and decide what to do.

### What `subjectId` names

`subjectId` is the key the baseline is stored under. It identifies one UI state,
not one test — a test observing three states needs three ids.

Its uniqueness scope is the baseline root, not the spec file and not the test.
Two observations that use the same id in one root address the same baseline and
overwrite each other, whichever files they live in.

The `/` is a directory in the baseline's path: `cart/empty` is written as
`cart/empty-chromium.webp`, so ids that share a prefix share a folder.

Omit `subjectId` and the id defaults to the test's title path, and the baseline
is filed under the `describe` titles with the test's own title as its name.
Renaming the test then orphans its baseline and the next run reports `new`, so
name long-lived subjects explicitly.

## Where the baseline is written

Approved baselines go to `.variance/baselines` unless you point `baselines`
somewhere else. Each one is two files, named for the subject and the browser
engine that painted it:

```
.variance/baselines/cart/empty-chromium.webp
.variance/baselines/cart/empty-chromium.json
```

The `.webp` is the approved image, kept losslessly. The `.json` records which renderer painted it
and what it may be compared against.

The path is a template, `{title}/{name}-{engine}` by default. Set
`varianceBaselinePath` in `use` to change it — for instance to
`{dir}/__baselines__/{file}/{title}/{name}-{engine}`, with `varianceBaselines`
at the repository root, to keep each image beside the spec that took it.
Projects that differ only in a scale factor, a colour scheme or a viewport
paint one path, and the run stops naming both; put `{project}` into the
template to file them apart. [Mobile visual regression
testing](mobile-visual-testing.md) has a configuration with a desktop and
phones. [Where baselines live](placement.md) lists the
tokens.

**Renderer identity** is what the `.json` records: the renderer and its engine
build, the OS and architecture, the device scale factor, the
fonts the renderer actually had, and digests of the stabilization and raster
settings it used. A reading is compared against the baseline under its own
identity first. Upgrade Chromium, change `deviceScaleFactor`, or run on a
machine with a different font stack, and the run compares against the baseline
it finds and names what moved as the cause of whatever changed.

Commit both files. They are ordinary tracked files and they are how the next run
and CI find the approved state. If your repository ignores `.variance/`, exclude
its contents rather than the directory so git still descends into it:

```gitignore
.variance/*
!.variance/baselines/
```

The images a run paints to compare are not baselines, and the fixture keeps them
out of this directory: they go to `renders/` in [your cache](cache.md), which
the fixture prunes once in each worker.

When no baseline pair exists, the observation is `new` and `assertUnchanged`
fails. A partial or unreadable pair is a store error, not a new subject.
[Baseline placement](placement.md) covers Git LFS and remote stores for
corpora too large to commit as blobs.

## Review, accept, and prove the rerun

Run the test that displays the state you want to keep. The commands below
assume one test in `cart.spec.ts` and one Playwright project. In a larger
suite, add `--grep` with the test title and `--project` with the project name
to each command. Check which tests ran before you update anything. An update
can also change other snapshots in the tests you run.

```bash
npx playwright test cart.spec.ts
```

The first `assertUnchanged` fails with `cart/empty: new` because there is no
approved baseline. If you already have a baseline and see `changed`, read the
reason and check the differences, including any change to the browser’s
accessibility tree.

Inspect the page at the observation step in Playwright’s UI.

```bash
npx playwright test cart.spec.ts --ui
```

Run the test in the UI. Check that the cart is empty and the page has
finished loading. If the state is wrong, fix the test or the application
before you update anything.

When the state is right, close the UI and update the snapshot.

```bash
npx playwright test cart.spec.ts --update-snapshots=changed
```

**The update takes a fresh capture.** It saves the image that this run
produces, including the first baseline for a new state. The helper accepts
updates in `changed` and `all` modes. Playwright’s default `missing` mode
leaves these baselines alone. The [CLI approval
command](start.md#run-the-first-review-loop) applies to a separate report.

Open the [newly written image and metadata](#where-the-baseline-is-written).
Check `cart/empty-chromium.webp` and its `.json` file before you commit
either. If the capture differs from what you intended, correct the cause
and review the replacement.

Run the same test again without the update flag.

```bash
npx playwright test cart.spec.ts
```

For a stable state, the observation now returns `unchanged` and the
assertion passes.

## Review a change on a pull request

A pull request that changes the cart fails your Playwright check. The job's log
names the observation and the reason:

```
Error: cart/empty: changed — 5,583 pixels differ across 1 faint region, only its colour changed
1 region(s), ordered by area — no causes were supplied, so this
ordering measures displacement rather than blame:
  5583px — at 17,133 (154×40)
      in button "Continue shopping"
```

You accept the change by committing the new baseline to the pull request's
branch. There is no comment with a box to tick: the `Variance-Authority/action`
step writes that comment from the report of `variance run`, and a Playwright run
writes no such report.

### Save the images from the CI job

A suite that uses `varianceFixtures` already saves the images and attaches them
to Playwright's HTML report, as [Seeing the
disagreement](../packages/playwright-test/README.md#seeing-the-disagreement)
describes. A direct call to `observe` saves none by default. Give it a directory
inside the test's own output directory:

```ts
const observation = await observe(page, page.getByTestId('cart'), testInfo, {
  subjectId: 'cart/empty',
  evidence: testInfo.outputPath('variance'),
});
```

A `changed` observation then leaves a before, an after and a diff image under
`test-results/`, in the folder of the test that failed. Upload `test-results/`
as an artifact of the job, also when the tests fail, so that a reviewer can open
them.

### Paint the baselines where CI paints

A baseline accepted on a Mac fails in a Linux job even when nobody changed the
cart, because the two machines draw text differently:

```
Error: cart/empty: changed — the baseline and this run were painted under different identities
(engine chromium@156.0.8078.4 → chromium@156.0.8078.80, platform darwin/arm64 → linux/arm64);
1,999 pixels differ across 3 regions, each changed in shape
```

When the cart did change, those pixels are counted together with the real
change, and a reviewer cannot tell them apart. So run the CI job in a pinned
container image, and accept baselines only from inside the same image. Use the
Playwright image whose version matches your installed `@playwright/test`.

After you do this, a plain `npx playwright test` on the Mac reports `changed`
for the same reason. Run the comparison in the container there too.

### Accept the change on the branch

Check out the pull request's branch and run the update in the container that the
CI job uses. The second volume keeps the container's Linux packages apart from
the `node_modules` on your machine:

```bash
docker run --rm --ipc=host -v "$PWD:/work" -v linux-modules:/work/node_modules -w /work \
  mcr.microsoft.com/playwright:v1.64.1-noble \
  sh -c "npm ci && npx playwright test cart.spec.ts --update-snapshots=changed"
```

`git status` lists the changed files of the baseline. Open the `.webp` to check
the picture, and compare `platform` in the `.json` with the one CI has.
The image does not decide the processor: on a Mac with Apple silicon this
command paints as `linux/arm64`, while a CI runner may be `linux/x64`. Text can
be drawn differently there too. If the check still reports different identities,
run the update on a machine with the same processor architecture as CI.

When the check says `the browser accessibility tree changed while no pixels
changed`, the images look the same and only the `.json` is modified. Its diff
shows the old and the new tree, under `accessibility`:

```diff
-      "- heading \"Cart\" [level=2]\n- paragraph: Your cart is empty\n- button \"Continue shopping\""
+      "- heading \"Cart\" [level=2]\n- paragraph: Your cart is empty\n- button \"Keep shopping\": Continue shopping"
```

Then commit the changed files and push. They are in the same pull request as the
code that changed them, so approving the pull request approves the baseline.
When the platforms match, the next run of the check returns `unchanged`.

If your routes or Storybook stories are compared by `variance run`, a reviewer
can accept from the comment instead. [Who accepts a
change](placement.md#who-accepts-a-change) compares the arrangements.

## Go deeper

Read [attribution](attribution.md) when a changed region must resolve to its
component and `file:line`, or [stabilization](stabilization.md) when the state is
not repeatable. The complete fixture, materialization, source, and multi-subject
contracts remain in the
[`@variance-authority/playwright-test` reference](../packages/playwright-test/README.md).
