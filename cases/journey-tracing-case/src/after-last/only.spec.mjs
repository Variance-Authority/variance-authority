// Each request is a document of its own on the worker's page: which journey a
// navigation carries, in a test and after the last one, is the thing under test.
import { expect, test } from '../shared-page/worker-page.mjs';

test('is the last test of its worker', async ({ page }) => {
  await page.goto('/?locale=en');
  await expect(page.getByTestId('quote')).toHaveText('1200 USD');
});

test.afterAll(async ({ workerPage }) => {
  // The only request for euros, and no test follows it to bring its lines home.
  await workerPage.goto('/?locale=de');
  await expect(workerPage.getByTestId('quote')).toHaveText('1200 EUR');
  // Read after the last test, so the state would hold whatever journey is on.
  await workerPage.context().storageState({ path: process.env.VA_STATE });
});
