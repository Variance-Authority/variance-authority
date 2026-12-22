import { test as base, expect } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('reads euros once the application dropped its cookies', async ({ page }) => {
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
  const answer = await page.evaluate(async () => {
    for (const cookie of document.cookie.split(';')) document.cookie = `${cookie.split('=')[0]}=; Max-Age=0; path=/`;
    return (await fetch('/api/quote?locale=de')).text();
  });
  expect(answer).toBe('1200 EUR');
});
