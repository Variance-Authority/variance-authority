// Probe for E-B-05. Passes on the unedited source, fails with edit E-B-05 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-05.spec.ts
// Pages needed: existing general.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-05.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform, expectToBeWithin } from './utils';

test('E-B-05: a primary-button drag pans by the distance moved, not more', async ({ page }) => {
  await page.goto('/tests/generic/pane/general');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const box = (await pane.boundingBox())!;
  const before = await getTransform(viewport);

  await pane.hover();
  await page.mouse.down();
  try {
    await page.mouse.move(box.x + box.width * 0.5 + 100, box.y + box.height * 0.5 + 100);
    await expect.poll(async () => (await getTransform(viewport)).translateX).not.toBe(before.translateX);
    const after = await getTransform(viewport);
    expectToBeWithin(after.translateX - before.translateX, 100, 2);
    expectToBeWithin(after.translateY - before.translateY, 100, 2);
  } finally {
    await page.mouse.up();
  }
});
