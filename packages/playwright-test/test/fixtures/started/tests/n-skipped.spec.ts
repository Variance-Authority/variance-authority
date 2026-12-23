import { REPORTING, test } from '../src/recorded.js';

test.skip('is skipped by its text', () => {});

test('opens a page', async ({ page }) => {
  await page.setContent(REPORTING);
});

test.skip('is skipped by its text, last', () => {});
