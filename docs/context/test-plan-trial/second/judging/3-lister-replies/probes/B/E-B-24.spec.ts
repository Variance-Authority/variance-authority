// Probe for E-B-24. Passes on the unedited source, fails with edit E-B-24 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-24.spec.ts
// Pages needed: probes/B/pages/probe-classes.ts and probes/B/pages/probe-classes-pan-on-scroll.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-24.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform, expectToStay } from './utils';

test('E-B-24: panOnScroll: the wheel over a nowheel element does not pan', async ({ page }) => {
  await page.goto('/tests/generic/pane/probe-classes-pan-on-scroll');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
  const node = page.locator('[data-id="nowheel-node"]');
  const before = await getTransform(viewport);

  await node.hover();
  await page.mouse.wheel(100, 100);

  await expectToStay(() => getTransform(viewport), before, 500);
});
