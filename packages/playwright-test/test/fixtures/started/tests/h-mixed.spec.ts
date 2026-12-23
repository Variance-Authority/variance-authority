import { test as plain } from '@playwright/test';
import { createVariance } from '@variance-authority/playwright-test';
import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

// Two sets of worker fixtures, so Playwright runs the two tests in two workers.
test('starts nothing, where the fixture records', async ({ page }) => {
  await page.setContent(REPORTING);
});

plain('starts a program, where only the additive helper records', async ({ page }, testInfo) => {
  await page.setContent(REPORTING);
  const session = await createVariance(page, testInfo, { tests: true });
  start('late');
  await session.observe(page.locator('main'));
  await session.close();
});
