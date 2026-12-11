// Probe for E-B-30. Passes on the unedited source, fails with edit E-B-30 (see parts/B.txt).
// Copy to (work copy): tests/playwright/e2e/probe-E-B-30.spec.ts
// Pages needed: probes/B/pages/probe-controlled-viewport.ts
// Run: cd <work copy>/tests/playwright && node_modules/.bin/playwright test -c playwright.react.config.ts --retries=0 e2e/probe-E-B-30.spec.ts
//      (starts the example app on port 3217; nothing else may be listening on 3217, or reuseExistingServer serves an unedited app)
import { test, expect } from './fixtures';
import { FRAMEWORK } from './constants';

test('E-B-30: a controlled viewport is synced into pan/zoom, so a drag starts from it', async ({ page }) => {
  const reported: { x: number; y: number; zoom: number }[] = [];
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.startsWith('probe-viewport ')) reported.push(JSON.parse(text.slice('probe-viewport '.length)));
  });

  await page.goto('/tests/generic/pane/probe-controlled-viewport');
  await page.waitForSelector('[data-id="first-edge"]', { timeout: 5000 });
  const pane = page.locator(`.${FRAMEWORK}-flow__pane`);
  const box = (await pane.boundingBox())!;
  const start = { x: box.x + box.width * 0.75, y: box.y + box.height * 0.75 };

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x - 80, start.y - 80, { steps: 4 });
  await page.mouse.up();

  // controlled viewport (100, 50) moved by (-80, -80)
  await expect.poll(() => reported.at(-1)?.x).toBeCloseTo(20, 0);
  expect(reported.at(-1)!.y).toBeCloseTo(-30, 0);
});
