// The worker's page is first asked for by a hook, and asks for its last quote
// while it is torn down.
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures).extend({
  workerPage: [
    async ({ browser }, use, { project }) => {
      const page = await browser.newPage({ baseURL: project.use.baseURL });
      await use(page);
      await page.goto('/?locale=de');
      await page.getByText('1200 EUR').waitFor();
      await page.close();
    },
    { scope: 'worker' },
  ],
});

test.beforeAll(({ workerPage }) => workerPage.goto('/?locale=en'));

test('asks for dollars', async ({ workerPage }) => {
  await workerPage.goto('/?locale=en');
  await expect(workerPage.getByTestId('quote')).toHaveText('1200 USD');
});
