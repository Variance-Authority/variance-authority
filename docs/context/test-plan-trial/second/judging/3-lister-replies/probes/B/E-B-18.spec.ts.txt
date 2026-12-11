// Probe for E-B-18. Passes on the unedited source, fails with edit E-B-18 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-18.spec.ts
// Pages needed: probes/B/pages/probe-pinch-off.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-18.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, type Locator } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform, expectToStay } from './utils';

// Dispatches a synthetic wheel event on the pane, so modifier flags and deltaMode are exact
// and no key press reaches the key handlers (Shift is the selection key, Control may be the zoom key).
async function dispatchWheel(pane: Locator, init: WheelEventInit) {
  const box = (await pane.boundingBox())!;
  await pane.evaluate(
    (el, eventInit) => {
      el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, ...eventInit }));
    },
    { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, ...init }
  );
}

test('E-B-18: zoomOnPinch false: Ctrl + wheel does not zoom', async ({ page }) => {
  await page.goto('/tests/generic/pane/probe-pinch-off');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const before = await getTransform(viewport);

  await dispatchWheel(pane, { deltaY: 50, ctrlKey: true });

  await expectToStay(() => getTransform(viewport), before, 500);
});
