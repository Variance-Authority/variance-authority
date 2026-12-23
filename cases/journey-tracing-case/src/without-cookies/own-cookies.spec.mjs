import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('reads euros with an API call that sets its own cookies', async ({ page }) => {
  await page.goto('/?locale=en');
  const euros = await page.request.get('/api/quote?locale=de', { headers: { Cookie: 'session=kept' } });
  expect(await euros.text()).toBe('1200 EUR');
});
