// Probe for E-B-22. Passes on the unedited source, fails with edit E-B-22 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-22.spec.ts
// Pages needed: existing general.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-22.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform } from './utils';

test('E-B-22: scrolling down on the default pane zooms out', async ({ page }) => {
  await page.goto('/tests/generic/pane/general');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const before = await getTransform(viewport);

  await pane.hover();
  await page.mouse.wheel(0, 100);

  await expect.poll(async () => (await getTransform(viewport)).scale).toBeLessThan(before.scale);
});
