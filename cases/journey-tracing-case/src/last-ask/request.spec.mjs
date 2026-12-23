// The `request` fixture has a jar of its own that the suite may save, so it
// carries no journey, and nothing here asks the service again after it.
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('asks for dollars, then for euros with `request`', async ({ page, request }) => {
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
  expect(await (await request.get('/api/quote?locale=de')).text()).toBe('1200 EUR');
});
