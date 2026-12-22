// The suite's own worker fixture comes before ours, so its page is opened before
// our recorder starts and asks for euros after it has stopped.
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base
  .extend({
    keeper: [
      async ({ browser }, use, { project }) => {
        const page = await browser.newPage();
        await use();
        await page.goto(`${project.use.baseURL}/?locale=de`);
        await expect(page.getByTestId('quote')).toHaveText('1200 EUR');
        await page.close();
      },
      { scope: 'worker', auto: true },
    ],
  })
  .extend(varianceFixtures);

test('asks for dollars', async ({ page }) => {
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});
