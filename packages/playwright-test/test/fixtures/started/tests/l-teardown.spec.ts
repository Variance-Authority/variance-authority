import { test as base } from '@playwright/test';
import { varianceFixtures, type VarianceFixtures, type VarianceWorkerFixtures } from '@variance-authority/playwright-test';
import { REPORTING } from '../src/recorded.js';
import { start } from '../src/start.js';

// Set up before the recorder's own worker fixture, so torn down after it.
const test = base.extend<object, { server: void }>({
  // eslint-disable-next-line no-empty-pattern
  server: [async ({}, use) => {
    await use();
    start('late');
  }, { scope: 'worker', auto: true }],
}).extend<VarianceFixtures, VarianceWorkerFixtures>(varianceFixtures);

test('starts nothing itself', async ({ page }) => {
  await page.setContent(REPORTING);
});
