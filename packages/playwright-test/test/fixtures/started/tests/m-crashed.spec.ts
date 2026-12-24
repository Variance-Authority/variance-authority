import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

test.describe.configure({ retries: 1 });

// The first attempt takes its worker down, and what it started goes with it.
test('starts a program and loses its worker', async ({ page }, testInfo) => {
  if (testInfo.retry === 0) {
    start('during');
    process.exit(1);
  }
  await page.setContent(REPORTING);
});
