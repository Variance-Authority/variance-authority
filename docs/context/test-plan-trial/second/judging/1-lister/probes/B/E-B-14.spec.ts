// Probe for E-B-14. Passes on the unedited source, fails with edit E-B-14 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-14.spec.ts
// Pages needed: existing non-defaults.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-14.spec.ts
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

test.describe('non-Mac user agent', () => {
  // isMacOs() reads navigator.userAgent; the Shift branch only runs off macOS
  test.use({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  });

  test('E-B-14: Shift + vertical scroll pans horizontally (panOnScroll, not macOS)', async ({ page }) => {
    await page.goto('/tests/generic/pane/non-defaults');
    await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
    const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
    const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
    const before = await getTransform(viewport);

    await dispatchWheel(pane, { deltaX: 0, deltaY: 100, shiftKey: true });

    await expect.poll(async () => (await getTransform(viewport)).translateX).toBeCloseTo(before.translateX - 50, 0);
    expect((await getTransform(viewport)).translateY).toBe(before.translateY);
  });
});
