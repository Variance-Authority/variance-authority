// Probe for E-B-01. Passes on the unedited source, fails with edit E-B-01 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-01.spec.ts
// Pages needed: existing non-defaults.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-01.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform, expectToStay } from './utils';

test('E-B-01: autoPanOnNodeDrag false: holding a dragged node in the corner does not pan', async ({ page }) => {
  await page.goto('/tests/generic/pane/non-defaults');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const node = page.locator('[data-id="1"]');
  const transformBefore = await getTransform(viewport);
  const nodeBefore = await node.boundingBox();

  await node.hover();
  await page.mouse.down();
  try {
    await page.mouse.move(10, 10, { steps: 10 });
    // the drag itself has happened ...
    await expect.poll(async () => (await node.boundingBox())!.x).not.toBe(nodeBefore!.x);
    // ... and the viewport stays put while the node is held in the corner
    await expectToStay(() => getTransform(viewport), transformBefore, 1000);
  } finally {
    await page.mouse.up();
  }
});
