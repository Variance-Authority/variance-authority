import { expect, keptPage, test } from './kept.mjs';

test('is the second to need the kept page', async ({ browser, baseURL }) => {
  const page = await keptPage(browser, baseURL);
  await expect(page.getByTestId('quote')).toHaveText('1200 EUR');
});
