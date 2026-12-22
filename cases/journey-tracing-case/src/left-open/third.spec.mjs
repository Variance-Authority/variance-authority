import { expect, keptPage, test } from './kept.mjs';

let quote;

test.beforeAll(async ({ browser, baseURL }) => {
  const page = await keptPage(browser, baseURL);
  quote = await page.getByTestId('quote').textContent();
  await page.close();
});

test('is told what its hook read on the kept page, which is closed by now', async ({ page }) => {
  expect(quote).toBe('1200 EUR');
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});
