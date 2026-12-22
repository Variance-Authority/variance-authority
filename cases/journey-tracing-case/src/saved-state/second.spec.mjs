import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test.use({ storageState: process.env.VA_STATE });

test('starts from the saved state', async ({ request, page }) => {
  // The only request for euros, sent with the cookies of the saved state.
  expect(await (await request.get('/api/quote?locale=de')).text()).toBe('1200 EUR');
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});
