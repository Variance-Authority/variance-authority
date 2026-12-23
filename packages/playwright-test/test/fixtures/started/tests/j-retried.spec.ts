import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

test.describe.configure({ retries: 1 });

// A retry runs in a new worker, and the first one ended with no page opened.
test('starts a program and fails before its page', async ({ page }, testInfo) => {
  if (testInfo.retry === 0) {
    start('during');
    throw new Error('the first attempt');
  }
  await page.setContent(REPORTING);
});
