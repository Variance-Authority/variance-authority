// Probe for E-B-11. Passes on the unedited source, fails with edit E-B-11 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-11.spec.ts
// Pages needed: probes/B/pages/probe-scroll-horizontal.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-11.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform } from './utils';

test('E-B-11: panOnScrollMode horizontal ignores the vertical wheel delta', async ({ page }) => {
  await page.goto('/tests/generic/pane/probe-scroll-horizontal');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const before = await getTransform(viewport);

  await pane.hover();
  await page.mouse.wheel(100, 100);

  await expect.poll(async () => (await getTransform(viewport)).translateX).not.toBe(before.translateX);
  expect((await getTransform(viewport)).translateY).toBe(before.translateY);
});
