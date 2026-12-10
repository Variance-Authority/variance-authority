// Probe for E-B-27. Passes on the unedited source, fails with edit E-B-27 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-27.spec.ts
// Pages needed: existing general.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-27.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform, expectToStay } from './utils';

test('E-B-27: while a connection is in progress a pane gesture (double click) does not zoom', async ({ page }) => {
  await page.goto('/tests/generic/pane/general');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const handle = page.locator(`[data-id="1"] .${FRAMEWORK}-flow__handle`);
  const connectionLine = page.locator(`.${FRAMEWORK}-flow__connection`);
  const box = (await pane.boundingBox())!;
  // away from the edges, so connection auto-pan does not move the view
  const target = { x: box.x + box.width * 0.75, y: box.y + box.height * 0.5 };

  await handle.hover();
  await page.mouse.down();
  try {
    await page.mouse.move(target.x, target.y, { steps: 10 });
    await expect(connectionLine).toBeAttached();
    const before = await getTransform(viewport);

    // the d3 dblclick zoom goes through the same filter as drags and touches
    await pane.evaluate(
      (el, point) => {
        el.dispatchEvent(
          new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: point.x, clientY: point.y })
        );
      },
      target
    );

    await expectToStay(async () => (await getTransform(viewport)).scale, before.scale, 600);
  } finally {
    await page.mouse.up();
  }
});
