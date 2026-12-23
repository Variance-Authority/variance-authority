import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

start('loaded');
test.beforeAll(() => start('before'));
test.afterAll(() => start('after'));

test('starts a program', async ({ page }) => {
  start('during');
  await page.setContent(REPORTING);
});

test('starts it again', async ({ page }) => {
  start('during');
  await page.setContent(REPORTING);
});
