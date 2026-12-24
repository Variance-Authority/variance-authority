import { test } from '@playwright/test';
import { createVariance } from '@variance-authority/playwright-test';
import { REPORTING } from '../src/recorded.js';
import { start } from '../src/start.js';

test.afterAll(() => start('late'));

// Nothing of ours runs once the session is closed, so nobody can say what the hook above starts.
test('closes its session before its hooks run', async ({ page }, testInfo) => {
  await page.setContent(REPORTING);
  const session = await createVariance(page, testInfo, { tests: true });
  await session.observe(page.locator('main'));
  await session.close();
});
