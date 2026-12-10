// Probe for E-B-29. Passes on the unedited source, fails with edit E-B-29 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-29.spec.ts
// Pages needed: probes/B/pages/probe-pinch-off.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-29.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform, expectToStay } from './utils';

test.describe('touch input', () => {
  test.use({ hasTouch: true });

  test('E-B-29: zoomOnPinch false: a two-finger touch gesture does not zoom', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'CDP touch input is only available in Chromium.');
    await page.goto('/tests/generic/pane/probe-pinch-off');
    await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
    const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
    const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
    const box = (await pane.boundingBox())!;
    const c = { x: box.x + box.width * 0.75, y: box.y + box.height * 0.75 };
    const before = await getTransform(viewport);

    const client = await page.context().newCDPSession(page);
    try {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [
          { x: c.x - 30, y: c.y, id: 0 },
          { x: c.x + 30, y: c.y, id: 1 },
        ],
      });
      for (let step = 1; step <= 4; step++) {
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [
            { x: c.x - 30 - step * 25, y: c.y, id: 0 },
            { x: c.x + 30 + step * 25, y: c.y, id: 1 },
          ],
        });
      }
      await expectToStay(async () => (await getTransform(viewport)).scale, before.scale, 500);
    } finally {
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await client.detach();
    }
  });
});
