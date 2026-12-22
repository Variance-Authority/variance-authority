import { expect, test } from './rate.mjs';

test('is the second to read the rate', async ({ rate, page }) => {
  expect(rate).toBe('1200 EUR');
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});
