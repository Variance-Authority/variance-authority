// The service goes on working after it answered the page, and the last thing the
// worker does is wait for the effect of that work.
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures).extend({
  settles: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use, { project }) => {
      await use();
      expect(await (await fetch(`${project.use.baseURL}/api/worked`)).text()).toBe('1200 EUR');
    },
    { scope: 'worker', auto: true },
  ],
});

test('leaves the service working', async ({ page }) => {
  await page.goto('/?locale=en&late=300');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});
