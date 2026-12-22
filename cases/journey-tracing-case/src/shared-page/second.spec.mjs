import { expect, test } from './worker-page.mjs';

test.beforeAll(async ({ workerPage }) => {
  // Between two tests, and the only request for euros: charged to the test
  // before it, an edit to that line would leave this file out.
  await workerPage.goto('/?locale=de');
  await expect(workerPage.getByTestId('quote')).toHaveText('1200 EUR');
});

test('is the second on the shared page', async ({ page }) => {
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});
