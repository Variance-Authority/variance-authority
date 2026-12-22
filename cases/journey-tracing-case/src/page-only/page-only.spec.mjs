// What most specs look like: nothing here names a fixture of ours, and the
// service still has to learn which test it is serving. A document and a context
// per test, because how the context was opened is the thing under test.
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('asks for the page alone', async ({ page }) => {
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});

test('opens its own context', async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${baseURL}/?locale=de`);
  await expect(page.getByTestId('quote')).toHaveText('1200 EUR');
  await context.close();
});
