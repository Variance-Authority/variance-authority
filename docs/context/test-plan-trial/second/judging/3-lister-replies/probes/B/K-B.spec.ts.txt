// Probe for K-B. Passes on the unedited source, fails with edit K-B (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-K-B.spec.ts
// Pages needed: existing examples/react/src/generic-tests/pane/non-defaults.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-K-B.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform } from './utils';

test('K-B: defaultViewport zoom is applied as given', async ({ page }) => {
  await page.goto('/tests/generic/pane/non-defaults');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);

  expect((await getTransform(viewport)).scale).toBe(1.234);
});
