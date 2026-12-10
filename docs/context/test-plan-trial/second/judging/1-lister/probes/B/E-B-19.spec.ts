// Probe for E-B-19. Passes on the unedited source, fails with edit E-B-19 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-19.spec.ts
// Pages needed: existing non-defaults.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-19.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect, type Locator } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform } from './utils';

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

test('E-B-19: panOnScroll: Ctrl + wheel (pinch) zooms instead of panning', async ({ page }) => {
  await page.goto('/tests/generic/pane/non-defaults');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const before = await getTransform(viewport);

  await dispatchWheel(pane, { deltaY: 50, ctrlKey: true });

  await expect.poll(async () => (await getTransform(viewport)).scale).toBeLessThan(before.scale);
});
