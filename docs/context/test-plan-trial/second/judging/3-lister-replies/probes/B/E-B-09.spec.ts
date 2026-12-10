// Probe for E-B-09. Passes on the unedited source, fails with edit E-B-09 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-09.spec.ts
// Pages needed: existing activation-keys.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-09.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform } from './utils';

test('E-B-09: without the Control activation key a primary drag does not pan', async ({ page }) => {
  await page.goto('/tests/generic/pane/activation-keys');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const box = (await pane.boundingBox())!;
  const before = await getTransform(viewport);

  await pane.hover();
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5 + 100, box.y + box.height * 0.5 + 100, { steps: 4 });
  await page.mouse.up();

  expect(await getTransform(viewport)).toEqual(before);
});
