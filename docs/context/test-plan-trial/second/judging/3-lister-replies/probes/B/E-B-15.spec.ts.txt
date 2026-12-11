// Probe for E-B-15. Passes on the unedited source, fails with edit E-B-15 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-15.spec.ts
// Pages needed: probes/B/pages/probe-classes.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-15.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform } from './utils';

test('E-B-15: a drag that starts inside a nopan element does not pan', async ({ page }) => {
  await page.goto('/tests/generic/pane/probe-classes');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const node = page.locator('[data-id="nopan-node"]');
  const box = (await node.boundingBox())!;
  const before = await getTransform(viewport);

  await node.hover();
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 100, box.y + box.height / 2 + 100, { steps: 4 });
  await page.mouse.up();

  expect(await getTransform(viewport)).toEqual(before);
});
