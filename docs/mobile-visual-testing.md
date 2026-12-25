# Mobile visual regression testing

Mobile visual regression testing compares each screen of your site or app, at
phone size, with an image you approved earlier. A style that applies only to
touch screens can break on phones while the desktop image stays the same. For a
site, run your existing [Playwright](start-playwright.md) test once for each
device you support, and give each device its own approved image. The test then
fails on the devices that changed and passes on the others. For a native app,
[compare the screenshots](#compare-screenshots-of-a-native-app) your device
tests already take.

## What a phone-only regression looks like

<!-- figure: phone-only -->

This checkout page has one rule for touch screens, which makes its buttons
taller:

```css
@media (pointer: coarse) {
  button { padding: 18px; }
}
```

Delete the rule and nothing changes on a desktop, where the pointer is a mouse.
On a phone the Pay now button becomes harder to tap. The same test, run for a
desktop and for a phone held both ways, reports this:

```text
✓ [desktop] checkout
✘ [pixel-7] checkout: changed — 0 pixels differ across 0 regions; 52 pixel rows removed in 2 places, …
✘ [pixel-7-landscape] checkout: changed — 42,689 pixels differ across 1 region, its shape changed
```

On the upright phone the only change is that the image is shorter: rows of pixels
are gone, and every row that is left looks the same. That is why it counts 0
pixels that differ.

The [mobile example](../examples/mobile-case) contains a page like this one, its
images and its report.

## Test each device against its own baseline

A baseline is the approved image. You need Node.js 22.15 or newer and a
Playwright test that opens the page.

1. Install the packages and a browser:

   ```bash
   npm install --save-dev @variance-authority/playwright-test @playwright/test
   npx playwright install chromium
   ```

2. List your devices as Playwright projects. `{project}` in the path gives each
   device its own folder of baselines:

   ```ts
   // playwright.config.ts
   import { defineConfig, devices } from '@playwright/test';
   import type { VarianceFixtures, VarianceWorkerFixtures } from '@variance-authority/playwright-test';

   export default defineConfig<VarianceFixtures, VarianceWorkerFixtures>({
     testDir: 'tests',
     use: {
       baseURL: 'http://localhost:4173',
       varianceBaselinePath: '{project}/{title}/{name}-{engine}',
     },
     projects: [
       { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
       { name: 'pixel-7', use: { ...devices['Pixel 7'] } },
       { name: 'pixel-7-landscape', use: { ...devices['Pixel 7 landscape'] } },
     ],
   });
   ```

3. Compare the part of the page you care about:

   ```ts
   // tests/checkout.spec.ts
   import { test as base } from '@playwright/test';
   import {
     assertUnchanged,
     varianceFixtures,
     type VarianceFixtures,
     type VarianceWorkerFixtures,
   } from '@variance-authority/playwright-test';

   const test = base.extend<VarianceFixtures, VarianceWorkerFixtures>(varianceFixtures);

   test('checkout', async ({ page, variance }) => {
     await page.goto('/checkout');
     assertUnchanged(await variance(page.locator('main')));
   });
   ```

4. Start your site, look at the page on each device, then keep the images:

   ```bash
   npx playwright test --update-snapshots=changed
   ```

   Commit `.variance/baselines`. Without this step the first run fails with
   `checkout: new`, because there is nothing to compare with.

5. Run `npx playwright test` after each change. When a phone image changes on
   purpose, approve it for that phone alone:

   ```bash
   npx playwright test --project=pixel-7 --update-snapshots=changed
   ```

   The landscape test keeps failing until you approve its image too.

If two projects use the same baseline path, the run stops with an error and
suggests `{project}`. [Where images are kept and rendered](placement.md)
describes the other parts of the path.

A team can approve images in [Tribunal](../packages/tribunal/README.md), the
review service. Tribunal does not read the images that the steps above save. It
needs a second setup, in which the command line tool takes the images and sends
them. The [mobile example](../examples/mobile-case) has that setup, with one
image and one decision for each device.

## Draw iPhone pages in WebKit

Playwright opens `devices['iPhone 15']` in WebKit, the engine that Safari uses.
The comparison image is a second drawing of that page, and it is made in
Chromium unless you say otherwise. A bug in how WebKit draws the page would not
be in it. To draw each image in the engine that opened the page, install WebKit
and add a renderer to the test file:

```bash
npm install --save-dev @variance-authority/playwright
npx playwright install webkit
```

```ts
import { createPlaywrightRenderer } from '@variance-authority/playwright/renderer';

const test = base
  .extend<VarianceFixtures, VarianceWorkerFixtures>(varianceFixtures)
  .extend<object, Pick<VarianceWorkerFixtures, 'varianceRenderers'>>({
    varianceRenderers: [async ({ browserName }, use) => {
      const launched = new Map<string, ReturnType<typeof createPlaywrightRenderer>>();
      await use({
        // One for each timezone and locale your tests set.
        for: (region) => {
          const key = `${region.timezoneId} ${region.locale}`;
          const renderer = launched.get(key) ?? createPlaywrightRenderer({ ...region, browser: browserName });
          launched.set(key, renderer);
          return renderer;
        },
      });
      for (const renderer of launched.values()) await (await renderer).close();
    }, { scope: 'worker' }],
  });
```

Then add the phone to `projects`:

```ts
{ name: 'iphone-15', use: { ...devices['iPhone 15'] } },
```

Its baseline is `iphone-15/checkout-webkit.webp`. WebKit draws text with the
fonts of the computer it runs on, so make and compare these images on the same
operating system.

## Compare screenshots of a native app

A native app has no web page to read, so you compare the screenshot itself.
Appium, Maestro and Detox can each save one as a PNG. Install three packages:

```bash
npm install --save-dev @variance-authority/observe @variance-authority/png @variance-authority/store
```

Save this script as `compare-screen.mjs`, and describe your own devices in it:

```js
import { readFile } from 'node:fs/promises';
import { observeCaptureAgainstBaseline, summarizeObservation } from '@variance-authority/observe';
import { foreignRaster } from '@variance-authority/png';
import { createDurableStore } from '@variance-authority/store/durable';
import { keptRaster } from '@variance-authority/store/keep';

// What took the screenshot: device, system, app, orientation, pixel density.
const devices = {
  'pixel-7': { painter: 'pixel-7/android-14/com.example.shop@portrait', scale: 2.625 },
  'iphone-15': { painter: 'iphone-15/ios-17.4/com.example.shop@portrait', scale: 3 },
};

const [file, project, name, accept] = process.argv.slice(2);
const raster = foreignRaster(await readFile(file), devices[project]);
const key = { subject: name, name, project };
const store = createDurableStore('.variance/baselines', {
  cacheRoot: '.variance/cache',
  path: '{project}/{name}',
});

const observation = await observeCaptureAgainstBaseline(
  { artifactVersion: 1, subject: { id: name }, material: { kind: 'raster', raster } },
  key,
  { store },
);
console.log(summarizeObservation(observation));

if (accept === '--accept') await store.put(key, await keptRaster(raster));
else if (observation.verdict !== 'unchanged') process.exitCode = 1;
```

Approve the first screenshot, then compare the next one:

```bash
node compare-screen.mjs checkout.png pixel-7 checkout --accept
```

```bash
node compare-screen.mjs checkout.png pixel-7 checkout
```

```text
checkout: unchanged — no pixels differ
```

A changed screen prints `changed` with the number of pixels, and the command
fails. Give each orientation its own entry in `devices`, as you do for each
phone.

- **Keep the status bar out of the image.** A clock that shows another minute
  is a changed screen. Crop the bar, or set a fixed time on the device.
- **Expect pixels, not causes.** The result says where the image changed. It
  names no component or style, because a screenshot contains neither.
- **Review the files in your pull request.** `variance accept` and Tribunal
  take images that `variance run` made, and do not take a PNG from another tool.

## Supported devices and limits

| Where the screen is shown | How to compare it | What was checked |
|---|---|---|
| Android phone emulated in Chromium | Playwright project | Size, pixel density, touch styles, both orientations |
| iPhone emulated in WebKit | Playwright project and the WebKit renderer | Size, pixel density, touch styles, portrait |
| Chrome on an Android phone | Screenshot script | The script, with sample PNGs and no phone |
| Safari on an iPhone | Screenshot script | The script, with sample PNGs and no phone |
| Native app | Screenshot script | The script, with sample PNGs and no phone |
| Web page inside a native app | Screenshot script, for the whole screen | The script, with sample PNGs and no phone |

- **Emulation is not a phone.** Playwright gives a desktop browser the phone's
  size, density, touch input and user agent. The phone's fonts, graphics chip,
  browser toolbar and on-screen keyboard are not there.
- **A browser you connect to needs a size.** The Playwright test refuses a page
  whose window size Playwright did not set. Calling `page.setViewportSize()`
  allows it, and also replaces the device's own pixel density with an emulated
  one. For a real phone, use a screenshot.
- **Use a new name for a new device.** If you change the device or orientation
  of an existing project, the old and new images are compared and reported as
  `changed`. If only the window size, the orientation or the touch input is
  different, the report does not say that the device is the cause.
- **Accessibility trees of native apps are not read.** Neither is the page
  inside a native app: only its screenshot is compared.
