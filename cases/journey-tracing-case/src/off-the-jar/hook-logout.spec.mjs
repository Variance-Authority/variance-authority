// The application drops every cookie on a page the hook opened, and the page
// goes away with its browser, which closes no context of its own.
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('asks for dollars', async ({ page }) => {
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});

test.afterAll(async ({ playwright, baseURL }) => {
  const own = await playwright.chromium.launch();
  const page = await own.newPage({ baseURL });
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
  const euros = await page.evaluate(async () => {
    for (const cookie of document.cookie.split(';')) document.cookie = `${cookie.split('=')[0].trim()}=; Max-Age=0; path=/`;
    return (await fetch('/api/quote?locale=de')).text();
  });
  expect(euros).toBe('1200 EUR');
  await own.close();
});
