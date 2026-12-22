import { expect, test } from './worker-page.mjs';

test('is the first on the shared page', async ({ page }) => {
  await page.goto('/?locale=de');
  await expect(page.getByTestId('quote')).toHaveText('1200 EUR');
});
