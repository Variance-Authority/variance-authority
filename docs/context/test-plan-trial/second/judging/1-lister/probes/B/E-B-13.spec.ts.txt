// Probe for E-B-13. Passes on the unedited source, fails with edit E-B-13 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-13.spec.ts
// Pages needed: probes/B/pages/probe-scroll-horizontal.ts and probe-scroll-vertical.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-13.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';
import { getTransform } from './utils';

for (const [mode, moved, kept] of [
  ['horizontal', 'translateX', 'translateY'],
  ['vertical', 'translateY', 'translateX'],
] as const) {
  test(`E-B-13: panOnScrollMode ${mode} pans along one axis only`, async ({ page }) => {
    await page.goto(`/tests/generic/pane/probe-scroll-${mode}`);
    await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
    const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
    const viewport = page.locator(`.${FRAMEWORK}-flow__viewport`);
    const before = await getTransform(viewport);

    await pane.hover();
    await page.mouse.wheel(100, 100);

    await expect.poll(async () => (await getTransform(viewport))[moved]).not.toBe(before[moved]);
    expect((await getTransform(viewport))[kept]).toBe(before[kept]);
  });
}
