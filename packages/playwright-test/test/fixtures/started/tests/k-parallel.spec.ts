import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

// Each test runs in a worker of its own where there are two.
test.describe.configure({ mode: 'parallel' });

test('opens a page', async ({ page }) => {
  await page.setContent(REPORTING);
  await page.waitForTimeout(1500);
});

test('starts a program and opens none', () => {
  start('during');
});
