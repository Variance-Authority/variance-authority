// Probe for E-B-10. Passes on the unedited source, fails with edit E-B-10 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-10.spec.ts
// Pages needed: existing general.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-10.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform } from './utils';

test('E-B-10: holding a connection near the top-left corner pans the view towards the bottom right', async ({ page }) => {
  await page.goto('/tests/generic/pane/general');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const handle = page.locator(`[data-id="1"] .${FRAMEWORK}-flow__handle`);
  const before = await getTransform(viewport);

  await handle.hover();
  await page.mouse.down();
  try {
    await page.mouse.move(10, 10, { steps: 10 });
    await expect.poll(async () => (await getTransform(viewport)).translateX).toBeGreaterThan(before.translateX);
    await expect.poll(async () => (await getTransform(viewport)).translateY).toBeGreaterThan(before.translateY);
  } finally {
    await page.mouse.up();
  }
});
