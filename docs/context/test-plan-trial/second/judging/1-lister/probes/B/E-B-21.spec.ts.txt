// Probe for E-B-21. Passes on the unedited source, fails with edit E-B-21 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-21.spec.ts
// Pages needed: probes/B/pages/probe-all-disabled.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-21.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform } from './utils';

test('E-B-21: every pan/zoom option off: a primary drag on the pane does not pan', async ({ page }) => {
  await page.goto('/tests/generic/pane/probe-all-disabled');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const box = (await pane.boundingBox())!;
  const start = { x: box.x + box.width * 0.75, y: box.y + box.height * 0.75 };
  const before = await getTransform(viewport);

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x - 80, start.y - 80, { steps: 4 });
  await page.mouse.up();

  expect(await getTransform(viewport)).toEqual(before);
});
