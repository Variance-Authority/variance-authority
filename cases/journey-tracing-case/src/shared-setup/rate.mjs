// A value the worker looks up once. No `auto`: the first test to name it has it
// set up while that test runs, and the next one finds it made.
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

export { expect };

export const test = base.extend(varianceFixtures).extend({
  rate: [
    async ({ browser }, use, { project }) => {
      const page = await browser.newPage({ baseURL: project.use.baseURL });
      await page.goto('/?locale=de');
      const quote = page.getByTestId('quote');
      await expect(quote).toHaveText('1200 EUR');
      const rate = await quote.textContent();
      await page.close();
      await use(rate);
    },
    { scope: 'worker' },
  ],
});
