import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

// The second project's worker opens no page, so it has a start to hand over and no crossing.
// eslint-disable-next-line no-empty-pattern
test('starts a program in the project that opens no page', async ({}, testInfo) => {
  test.skip(testInfo.project.name === 'on');
  start('during');
});

test('opens a page in the other', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'on');
  await page.setContent(REPORTING);
});
