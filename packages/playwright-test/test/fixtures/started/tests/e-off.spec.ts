import childProcess from 'node:child_process';
import { expect } from '@playwright/test';
import { createVariance } from '@variance-authority/playwright-test';
import { REPORTING, test } from '../src/recorded.js';
import { start } from '../src/start.js';

test.use({ varianceExecution: false });

test('leaves child_process as Node made it where the project records nothing', () => {
  expect(Object.getOwnPropertySymbols(childProcess).map(String)).not.toContain('Symbol(variance-authority.test-selection.started)');
  expect(childProcess.spawnSync.toString()).not.toContain('note(');
});

test('records through the additive helper all the same', async ({ page }, testInfo) => {
  await page.setContent(REPORTING);
  const session = await createVariance(page, testInfo, { tests: true });
  start('helper');
  await session.observe(page.locator('main'));
  await session.close();
});
