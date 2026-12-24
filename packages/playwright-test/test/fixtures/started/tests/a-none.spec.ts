import { REPORTING, test } from '../src/recorded.js';

test('starts nothing', async ({ page }) => {
  await page.setContent(REPORTING);
});
