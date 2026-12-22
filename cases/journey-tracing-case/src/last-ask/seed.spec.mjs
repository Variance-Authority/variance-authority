// The usual order: `request` prepares, and the page that follows brings home
// what the service ran for it.
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('asks for euros with `request`, then for dollars', async ({ page, request }) => {
  expect(await (await request.get('/api/quote?locale=de')).text()).toBe('1200 EUR');
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});
