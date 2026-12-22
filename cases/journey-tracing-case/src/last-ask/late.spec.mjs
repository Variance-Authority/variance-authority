// The service goes on working after it answered `request`, the page's visit is
// over before that work is, and the spec then waits for its effect.
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('waits for what `request` left the service doing', async ({ page, request }) => {
  await request.get('/api/quote?locale=en&late=300');
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
  expect(await (await request.get('/api/worked')).text()).toBe('1200 EUR');
});
