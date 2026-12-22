import { entering, test } from '../src/recorded.js';

// Playwright skips the second case when the first fails, which it does when the
// environment asks it to.
test.describe.configure({ mode: 'serial' });

test('adds', async ({ page }) => {
  await page.setContent(entering('adding'));
  if (process.env['FIXTURE_FAIL'] !== undefined) throw new Error('asked to fail');
});

test('removes', async ({ page }) => {
  await page.setContent(entering('removing'));
});
