// Probe for E-B-31. Passes on the unedited source, fails with edit E-B-31 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-31.spec.ts
// Pages needed: existing general.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-31.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform } from './utils';

test('E-B-31: a middle-button drag that starts on a node pans the pane', async ({ page }) => {
  await page.goto('/tests/generic/pane/general');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const node = page.locator('[data-id="2"]');
  const box = (await node.boundingBox())!;
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const before = await getTransform(viewport);

  await page.mouse.move(start.x, start.y);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(start.x - 80, start.y - 80, { steps: 4 });
  await page.mouse.up({ button: 'middle' });

  const after = await getTransform(viewport);
  expect(after.translateX).toBeCloseTo(before.translateX - 80, 0);
  expect(after.translateY).toBeCloseTo(before.translateY - 80, 0);
});
