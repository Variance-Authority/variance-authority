import { existsSync, writeFileSync } from 'node:fs';
import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

test.describe.configure({ retries: 1 });

// Playwright lists the skipped test before the mark is there, and the worker that loads this again runs it.
const mark = `${process.env['VARIANCE_AUTHORITY_COVERAGE']}.built`;
if (process.env['TEST_WORKER_INDEX'] !== undefined) writeFileSync(mark, '');

test.describe('once it is built', () => {
  test.skip(!existsSync(mark), 'not built');
  test('starts a program and loses its worker', async ({ page }, testInfo) => {
    if (testInfo.retry === 0) {
      start('during');
      process.exit(1);
    }
    await page.setContent(REPORTING);
  });
});

test('opens a page', async ({ page }) => {
  await page.setContent(REPORTING);
});
