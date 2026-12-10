// Probe for E-B-02. Passes on the unedited source, fails with edit E-B-02 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-02.spec.ts
// Pages needed: existing non-defaults.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-02.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform, expectToStay } from './utils';

test('E-B-02: autoPanOnConnect false: holding a connection in the corner does not pan', async ({ page }) => {
  await page.goto('/tests/generic/pane/non-defaults');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const handle = page.locator(`[data-id="1"] .${FRAMEWORK}-flow__handle`);
  const connectionLine = page.locator(`.${FRAMEWORK}-flow__connection`);
  const transformBefore = await getTransform(viewport);

  await handle.hover();
  await page.mouse.down();
  try {
    await page.mouse.move(0, 0, { steps: 10 });
    await expect(connectionLine).toBeAttached();
    await expectToStay(() => getTransform(viewport), transformBefore, 1000);
  } finally {
    await page.mouse.up();
  }
});
