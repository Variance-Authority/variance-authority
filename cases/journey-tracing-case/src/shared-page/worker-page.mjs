// One page for the worker, which Playwright documents for a suite that signs in
// once: the context outlives each test, and the service still has to be told
// which of them it is serving.
import { test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

export { expect } from '@playwright/test';

export const test = base.extend(varianceFixtures).extend({
  workerPage: [
    async ({ browser }, use, { project }) => {
      const context = await browser.newContext({ baseURL: project.use.baseURL });
      await use(await context.newPage());
      await context.close();
    },
    { scope: 'worker' },
  ],
  page: ({ workerPage }, use) => use(workerPage),
});
