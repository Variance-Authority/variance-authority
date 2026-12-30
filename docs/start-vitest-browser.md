# Add one baseline comparison to a Vitest browser-mode test

Vitest browser mode has already mounted your component in a real browser, which
is the expensive part. This page spends one call and one assertion on top of
it: the mounted subtree is read as a document rather than photographed,
repainted by a Chromium the Vitest process owns, and compared against an image
you approved.

## What this adds to a suite that already screenshots

Vitest browser mode can already screenshot the tab, and so can
`expect(locator).toHaveScreenshot()` in a Playwright suite. Both answer with a
pixel count and two images, and the only way to act on that answer is to open
the images and look. Three differences:

- **A changed region comes back named.** Each region is attributed to the
  component that rendered it, and to the `file:line` it was written at when the
  build emits source locations. That chain — region to box to component to
  line — is described in [attribution](attribution.md).
- **A baseline from a different machine is diffed with the machine named.** A
  run whose browser build, platform, device scale factor or font stack differs
  from the one that painted the baseline names what moved as the cause, before
  any component, instead of a page of changed pixels you have to triage.
- **The image does not come from the tab.** The mounted subtree is read as a
  document and repainted by one Chromium the Vitest process owns, so the
  baseline is a repaintable thing rather than a photograph of whichever browser
  your provider happened to mount in.

Your existing screenshot assertions keep working. This does not replace them or
read their baselines.

## What a baseline is here

You review images. Two separate things are involved in producing one:

- The **reading** is what the test collects in the tab: the markup, the CSS that
  applies to it, the component behind each node, the framework wiring, and the
  bytes of every resource the subtree references, fetched with the page's own
  `fetch` against the server that served them. It is the input to a paint, and
  it is not stored as the baseline.
- The directory store keeps an approved **image** as lossless WebP. Its
  JSON sidecar records the renderer identity and the component hashes
  used to explain a difference.

Reading the mount rather than screenshotting the tab is what lets the same
subject be painted again later and compared byte for byte, and what lets the
comparison name the machine that painted each side.

## Before you add the comparison

You need Vitest 5: npm refuses to install this integration beside Vitest 4.
Browser mode must already be running your component tests, and the locator you
would normally assert on must already resolve.

Component names, `file:line`, framework wiring and the [Suspense
guard](#a-subject-still-showing-a-suspense-fallback) are read from the React
tree. If you mount Vue or Svelte components, you get the image comparison, but
changed regions name no component, and the integration does not stop a capture
of a loading state. In the command below, replace `vitest-browser-react` with
`vitest-browser-vue` or `vitest-browser-svelte`.

Install the integration and the Chromium binary that paints the baseline:

```bash
npm install --save-dev @variance-authority/vitest-browser vitest-browser-react @vitest/browser-playwright
npx playwright install chromium
```

Playwright's browser binaries do not arrive with an `npm install`. Two browsers
are in play: the one your provider mounts components in, and the one the Vitest
process paints baselines with. The install above covers the second.

## Register the command

A test body in browser mode runs inside an iframe in a tab, and a tab has
neither the baseline directory nor a browser it can launch to paint with.
Vitest's command protocol carries the reading out to the Vitest process, and the
plugin is what registers that command. Without it, `variance()` throws with an
error that names the missing plugin.

```ts
// vitest.config.mts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { variancePlugin } from '@variance-authority/vitest-browser/node';

export default defineConfig({
  plugins: [react(), variancePlugin({ baselines: '.variance/baselines' })],
  test: {
    browser: {
      enabled: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
    },
  },
});
```

`variancePlugin` contributes only the command registration and a hook that
closes the browser when the run ends, so its position in `plugins` does not
matter.

`baselines` defaults to `.variance/baselines`; the line above is the default
written out. Use `varianceCommands(options)` instead when your config already
builds its own command map and you want to decide when the browser closes.

| option | default | what it decides |
| --- | --- | --- |
| `baselines` | `.variance/baselines` | the directory baselines are stored in |
| `store` | a durable store on `baselines` | an existing store, when baselines do not live in a directory |
| `renderer` | a Playwright renderer opened on first use | an existing renderer, whose lifetime then stays yours |
| `accept` | Vitest's own `--update` | whether this run may promote a candidate to a baseline |

### Commit the baselines

Commit the approved image and metadata so CI can find them. A missing
baseline gives `new`. By default it remains unapproved until you request
an update. Check the configured path if many subjects unexpectedly appear
as `new`. If the repository ignores `.variance/`, exclude its contents
while keeping the baseline directory.

```gitignore
.variance/*
!.variance/baselines/
```

The images a run paints to compare are not baselines, and the plugin keeps them
out of this directory: they go to `renders/` in [your cache](cache.md), which
the plugin prunes when the run closes.

[Baseline placement](placement.md) covers Git LFS and remote stores for corpora
too large to commit as blobs.

## Add the comparison

This example mounts a React component through `vitest-browser-react`.

```tsx
import { render } from 'vitest-browser-react';
import { expect, test } from 'vitest';
import { assertUnchanged, variance } from '@variance-authority/vitest-browser';
import { SaveButton } from './SaveButton';

test('save button, disabled', async () => {
  const screen = await render(<SaveButton disabled />);
  await expect.element(screen.getByRole('button')).toBeVisible();

  assertUnchanged(await variance(screen.container, { subjectId: 'save-button/disabled' }));
});
```

### The two calls

```ts
function variance(
  subject: Element | { element(): Element },
  options?: VarianceOptions,
): Promise<Observed>;

function assertUnchanged(observed: Observed): void;

function toBeUnchanged(observed: Observed): { pass: boolean; message: () => string };
```

The subject is any DOM element, or anything with an `element()` method — which
is every Vitest browser-mode locator. `screen.container` is
`vitest-browser-react`'s root element for the mount; if your binding does not
expose one, pass a locator instead:

```ts
assertUnchanged(await variance(screen.getByRole('button')));
```

`variance` returns the result rather than throwing on it. `assertUnchanged`
throws unless the verdict is `unchanged`, with the sentence the run would have
printed. `toBeUnchanged` is the same decision as a matcher function, for a suite
that composes its own `expect`.

`variance` does throw, rather than returning a verdict, in two cases:

- The subject is still showing a Suspense fallback (see below).
- No subject id could be derived because the call was made outside a test.

### Options

Every option goes in the second argument to `variance`.

| option | default | what it decides |
| --- | --- | --- |
| `subjectId` | the running test's full name | what the baseline is stored under |
| `subjectKind` | `'fixture'` | what produced the subject, recorded rather than guessed |
| `fonts` | none | the font stack this machine is asserted to have, as `family/weight/style/hash` |
| `features` | none | environment facts folded into the capture and into media-condition resolution |
| `sourceRoot` | none | the root component paths are made relative to, so `file:line` stays correct on another machine |
| `suspenseTimeoutMs` | `5000` | how long to wait for the subject's Suspense boundaries before refusing |
| `loading` | `false` | this subject's loading state is the thing being captured |
| `wiring` | `true` | read each node's framework wiring — hook count, keys, boundaries — as part of the compared identity |
| `holdings` | `false` | read what each boundary was handed and retained, as digests beside the reading |
| `sensitivity` | none | how much of this subject is asserted on, when it has been relaxed |

`subjectId` is the key the baseline is stored under, and it identifies one UI
state rather than one test: a test comparing three states needs three ids. Its
uniqueness scope is the baseline directory, so two calls using one id address
one baseline whatever files they live in. Left out, the id is the test's full
name, and renaming the test then leaves its baseline unreachable and the next
run reports `new` — so pass `subjectId` explicitly for any baseline you expect
to keep.

### Reading the verdict yourself

`Observed` includes the verdict and the evidence behind it, so a test can
branch instead of asserting:

```ts
const observed = await variance(screen.container);

if (observed.verdict === 'new') {
  console.log(observed.message);
} else {
  assertUnchanged(observed);
}
```

The fields worth reading: `subject`, `verdict`, `because` (one sentence saying
why it has that verdict), `message` (the whole formatted failure, regions
included), `regions` (the attributed changed regions), `missingFonts`,
`rendered` (`false` when the image came from the cache), and `signals`, which
reports the document and the pixels as separately observed boundaries.

There are four verdicts:

| verdict | what it means |
| --- | --- |
| `unchanged` | the stored baseline and this run's image were compared, and no pixels differ beyond the default policy's tolerance: antialiasing, and a colour change of up to 1%. The reason counts any pixels it forgave |
| `changed` | pixels differ; `regions` names what drew them, and the reason names a moved identity first |
| `new` | no baseline exists for this subject. Not a pass and not a failure |
| `ignored` | pixels differ and every one of them fell inside something you excluded |

`assertUnchanged` throws on all three of the others, `ignored` included, because
it asserts exactly what its name says.

## Run the first review loop

These commands assume the example above is the only test in
`SaveButton.test.tsx`. The first run should fail with
`save-button/disabled: new` when there is no baseline.

```bash
npx vitest run SaveButton.test.tsx
```

Inspect the disabled button in the browser and check which tests ran.
With the default plugin settings, `-u` takes a **fresh capture** and updates
snapshots across the selected tests. Limit the command to the intended
file and test name.

```bash
npx vitest run SaveButton.test.tsx -t 'save button, disabled' -u
```

**The update can still fail the assertion.** The plugin returns the verdict
it saw before writing. Check the failure and inspect the new `.webp` and
`.json` under `.variance/baselines`. If the files are missing or the state
is wrong, investigate before committing. Verify the same test without `-u`.

```bash
npx vitest run SaveButton.test.tsx -t 'save button, disabled'
```

Expect `unchanged` and a passing assertion. An explicit plugin option
overrides Vitest's flag. `accept: false` prevents promotion even with `-u`,
and `accept: true` enables it even on a normal run. Remove that override
before checking a baseline.

## Read a failure

There is no HTML report on this path: the failure message is the report. It
opens with the subject, the verdict and the sentence explaining it, then lists
each changed region with the component that drew it and the `file:line` it was
written at, made relative to `sourceRoot` when you passed one. Regions with no
component behind them are printed as coordinates and marked unattributed. The
list is ordered by area, and the message states that: area measures displacement
rather than blame, so a container pushed by an edit can outrank the edit itself.

The images themselves are files. The approved baseline is the `.webp` under the
baseline directory, beside the `.json` recording what painted it. The candidate
this run painted is in `renders/` in [your cache](cache.md), named by the
digest of the document it was painted from.

## Make CI judge a baseline you approved locally

The `.json` beside the approved `.webp` records the renderer and engine
build, platform and architecture, scale factor, fonts and rendering
settings. The default path names the engine.

This is why the tab's own screenshot is not used. A live screenshot has nothing
behind it that records which machine, which scale and which font stack produced
it, so nothing can name the machine when a later run differs from it.

The consequence is that a baseline approved on your laptop usually changes on a
CI runner: different platform, different fonts. The run says so — every such
subject names the fields that moved as the cause of its change — rather than
reporting a day of changed pixels nobody caused. Two ways to get a verdict about
your code instead of the machine:

- **Approve on the machine that judges.** Use the [scoped update](#run-the-first-review-loop)
  inside the CI image. Inspect the fresh capture and metadata before you
  commit them. A run on your laptop may still show differences.
- **Point every run at one renderer.** Pass `renderer` to the plugin — any
  `Renderer`, including one `connectRenderer` from
  `@variance-authority/remote/renderer` opens against a pinned machine running
  `serveRenderer`. Laptop and CI then share an identity because the same machine
  paints for both. That machine's renderer identity is fetched rather than
  declared, so a misconfigured endpoint cannot pass for the identity it does not
  paint under.

[Baseline placement](placement.md) covers where the bytes live under either
choice.

## A subject still showing a Suspense fallback

A subject still showing a Suspense fallback is refused rather than captured. The
locator assertion above it passes against a skeleton, and a baseline taken over
a skeleton records the wrong state: a slower machine records the skeleton, a
faster one records the content, and the next run reports the difference as a
regression. The refusal names the boundary and the component that renders it.

When the skeleton is the subject, declare it:

```ts
assertUnchanged(await variance(screen.container, { loading: true }));
```

The declaration is symmetric — a subject declared loading that then settles is
refused too, because a declaration nobody deleted would record whichever state
the machine's speed produced.

Media queries resolve against the iframe the test body runs in rather than the
browser tab, because that is the frame the component was laid out in. Animation,
caret blink and scroll position are held still before the reading, and what
stopped them is recorded in it, so two runs that stabilized differently are
not silently compared.

## Go deeper

Read [composition](composition.md) when this result joins a reading made by
another host, or [attribution](attribution.md) when a changed region must
resolve to its component and `file:line`. The
[`@variance-authority/vitest-browser` reference](../packages/vitest-browser/README.md)
owns the full option contracts. When the same components are tested under jsdom
instead, [start with `@variance-authority/unit-test`](start-unit.md).
