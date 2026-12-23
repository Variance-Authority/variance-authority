import { createVariance } from '@variance-authority/playwright-test';
import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

// The worker's fixture and a session of the additive helper both record this spec.
test('starts a program between the session and its end', async ({ page }, testInfo) => {
  await page.setContent(REPORTING);
  const session = await createVariance(page, testInfo, { tests: true });
  start('helper');
  await session.observe(page.locator('main'));
  await session.close();
});
