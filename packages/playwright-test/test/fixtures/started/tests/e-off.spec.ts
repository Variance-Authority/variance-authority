import { createVariance } from '@variance-authority/playwright-test';
import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

test.use({ varianceExecution: false });

test('records through the additive helper all the same', async ({ page }, testInfo) => {
  await page.setContent(REPORTING);
  const session = await createVariance(page, testInfo, { tests: true });
  start('helper');
  await session.observe(page.locator('main'));
  await session.close();
});
