import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

test.describe.configure({ retries: 1 });

// It answers for itself, and what it recorded is lost with the worker the next test takes down.
test('skips itself from its body', () => {
  test.skip();
});

test('starts a program and loses its worker', async ({ page }, testInfo) => {
  if (testInfo.retry === 0) {
    start('during');
    process.exit(1);
  }
  await page.setContent(REPORTING);
});
