import { test } from '@playwright/test';
import { createVariance } from '@variance-authority/playwright-test';
import { REPORTING } from '../src/recorded.js';
import { start } from '../src/start.js';

// Recorded by the additive helper: no fixture of ours runs in this spec.
test('starts a program between the session and its end', async ({ page }, testInfo) => {
  await page.setContent(REPORTING);
  const session = await createVariance(page, testInfo, { tests: true });
  start('helper');
  await session.observe(page.locator('main'));
  await session.close();
});
