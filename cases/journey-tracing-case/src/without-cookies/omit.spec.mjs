import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('reads euros with a request that asks the browser for no cookies', async ({ page }) => {
  await page.goto('/?locale=en');
  const euros = await page.evaluate(async () => (await fetch('/api/quote?locale=de', { credentials: 'omit' })).text());
  expect(euros).toBe('1200 EUR');
});
