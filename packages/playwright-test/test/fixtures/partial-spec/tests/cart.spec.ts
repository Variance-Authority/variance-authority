import { entering, later, test } from '../src/recorded.js';

// Each case enters a module the other does not, so an edit of one module has
// one case to run.
test('adds', async ({ page }) => {
  await page.setContent(entering('adding'));
});

// Slow, so the spec's time tells whether it counts this case.
later('removes', async ({ page }) => {
  await page.setContent(entering('removing'));
  await page.waitForTimeout(500);
});

// Skipped by the file's own text: a run that took the other two took the spec whole.
test.skip('wraps', async ({ page }) => {
  await page.setContent(entering('removing'));
});
