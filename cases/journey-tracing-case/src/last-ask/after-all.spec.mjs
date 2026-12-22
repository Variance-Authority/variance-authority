// The hook opens a page of its own, which no test ever drove.
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('asks for dollars', async ({ page }) => {
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});

test.afterAll(async ({ browser, baseURL }) => {
  const page = await browser.newPage();
  await page.goto(`${baseURL}/?locale=de`);
  await expect(page.getByTestId('quote')).toHaveText('1200 EUR');
  await page.close();
});
