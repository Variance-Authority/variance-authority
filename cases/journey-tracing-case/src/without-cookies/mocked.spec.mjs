import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('reads a price the test answers itself, without cookies', async ({ page }) => {
  await page.route('**/api/quote?locale=de', (route) => route.fulfill({ body: '7 EUR' }));
  await page.goto('/?locale=en');
  const answer = await page.evaluate(async () => (await fetch('/api/quote?locale=de', { credentials: 'omit' })).text());
  expect(answer).toBe('7 EUR');
});
