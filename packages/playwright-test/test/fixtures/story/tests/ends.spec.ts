import { expect } from '@playwright/test';
import { PAGE, test } from './shop-page.js';

// One case for each way a case run once ends, with no retry: the record keeps each end.
test('passes', async ({ page }) => {
  await page.setContent(PAGE);
  expect(await page.title()).toBe('');
});

test('fails', async ({ page }) => {
  await page.setContent(PAGE);
  expect(await page.title()).toBe('not the title');
});

test('is skipped', async ({ page }) => {
  await page.setContent(PAGE);
  test.skip(true, 'skipped once it has run');
});
