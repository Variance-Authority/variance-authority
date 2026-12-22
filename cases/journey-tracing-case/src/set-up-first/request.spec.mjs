// The suite's own worker fixture comes before ours, and its `request` context is
// made before our recorder starts and asks for euros after it has stopped.
import { expect, request, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base
  .extend({
    keeper: [
      // eslint-disable-next-line no-empty-pattern
      async ({}, use, { project }) => {
        const api = await request.newContext();
        await use();
        expect(await (await api.get(`${project.use.baseURL}/api/quote?locale=de`)).text()).toBe('1200 EUR');
        await api.dispose();
      },
      { scope: 'worker', auto: true },
    ],
  })
  .extend(varianceFixtures);

test('asks for dollars', async ({ page }) => {
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});
