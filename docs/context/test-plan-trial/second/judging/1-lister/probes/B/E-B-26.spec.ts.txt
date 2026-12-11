// Probe for E-B-26. Passes on the unedited source, fails with edit E-B-26 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-26.spec.ts
// Pages needed: existing non-defaults.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-26.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform, expectToStay } from './utils';

test('E-B-26: while a selection is in progress the wheel does not pan or zoom', async ({ page }) => {
  await page.goto('/tests/generic/pane/non-defaults');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const selection = page.locator(`.${FRAMEWORK}-flow__selection`);
  const box = (await pane.boundingBox())!;
  const start = { x: box.x + box.width * 0.75, y: box.y + box.height * 0.75 };
  const before = await getTransform(viewport);

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  try {
    await page.mouse.move(start.x - 80, start.y - 80, { steps: 4 });
    await expect(selection).toBeVisible();
    await page.mouse.wheel(100, 100);
    await expectToStay(() => getTransform(viewport), before, 500);
  } finally {
    await page.mouse.up();
  }
});
