import { createVariance } from '@variance-authority/playwright-test';
import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

// Both projects run this spec, and only the first one's worker is watched.
test('starts a program in either project', async ({ page }, testInfo) => {
  await page.setContent(REPORTING);
  const session = await createVariance(page, testInfo, { tests: true });
  start(testInfo.project.name === 'on' ? 'helper' : 'late');
  await session.observe(page.locator('main'));
  await session.close();
});
