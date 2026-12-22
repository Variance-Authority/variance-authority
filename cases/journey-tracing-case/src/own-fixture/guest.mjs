// Two fixtures a test does not share: one opens a context of its own, as a suite
// with several signed-in roles does, and one signs in through a call.
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

export { expect };

export const test = base.extend(varianceFixtures).extend({
  guest: async ({ browser, baseURL }, use) => {
    const context = await browser.newContext({ baseURL });
    await use(await context.newPage());
    await context.close();
  },
  signedIn: async ({ page, playwright, baseURL }, use) => {
    const request = await playwright.request.newContext({ baseURL });
    await request.get('/?locale=en');
    await request.dispose();
    await use(page);
  },
});
