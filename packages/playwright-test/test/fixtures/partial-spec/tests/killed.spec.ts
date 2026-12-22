import { entering, test } from '../src/recorded.js';

// Two cases in one worker, which dies in the second when the environment asks
// it to: Playwright runs that case again in a new worker, and not the first.
test('stays', async ({ page }) => {
  await page.setContent(entering('adding'));
});

test('dies', async ({ page }, testInfo) => {
  if (process.env['FIXTURE_KILL'] !== undefined && testInfo.retry === 0) process.exit(1);
  await page.setContent(entering('removing'));
});
