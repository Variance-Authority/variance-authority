import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

// In the second project the hook skips the test before any fixture is set up for it.
// eslint-disable-next-line no-empty-pattern
test.beforeAll(({}, testInfo) => {
  if (testInfo.project.name !== 'second') return;
  start('before');
  test.skip();
});

test('opens a page', async ({ page }) => {
  await page.setContent(REPORTING);
});
