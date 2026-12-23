import { common } from '../src/common.js';
import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

test.afterAll(() => start('after'));

test('opens a page', async ({ page }) => {
  await page.setContent(REPORTING);
});

// Last, so the hook above runs once a test of another file has answered.
common();
