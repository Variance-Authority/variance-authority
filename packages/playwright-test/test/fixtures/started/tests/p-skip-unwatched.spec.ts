import { test as plain } from '@playwright/test';
import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

test('opens a page', async ({ page }) => {
  await page.setContent(REPORTING);
});

plain('starts a program and skips itself, with no fixture to answer', () => {
  start('late');
  plain.skip();
});
