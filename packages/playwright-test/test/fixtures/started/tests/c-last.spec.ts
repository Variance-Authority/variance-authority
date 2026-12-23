import { REPORTING, test } from '../src/recorded.js';

test('starts nothing itself', async ({ page }) => {
  await page.setContent(REPORTING);
});
