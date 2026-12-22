import { expect, test } from './guest.mjs';

test('asks for the page', async ({ page }) => {
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});
