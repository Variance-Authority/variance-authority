// Signs in once and saves the state other tests start from, as Playwright's
// authentication guide has it. The state is the suite's own file: what it holds
// is what the suite put in the browser.
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('signs in and saves the state', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'session', value: 'signed-in', url: baseURL }]);
  await context.storageState({ path: process.env.VA_STATE });
  // After the save, and still this test's.
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});
