// Probe for E-B-08. Passes on the unedited source, fails with edit E-B-08 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-08.spec.ts
// Pages needed: existing activation-keys.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-08.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform, expectToStay } from './utils';

test('E-B-08: zoomOnScroll false: the wheel does not zoom', async ({ page }) => {
  await page.goto('/tests/generic/pane/activation-keys');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const before = await getTransform(viewport);

  await pane.hover();
  await page.mouse.wheel(0, 100);

  await expectToStay(async () => (await getTransform(viewport)).scale, before.scale, 500);
});
