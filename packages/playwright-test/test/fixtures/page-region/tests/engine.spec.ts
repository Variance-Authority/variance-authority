import { test as base } from '@playwright/test';
import { observe, varianceFixtures, type VarianceFixtures, type VarianceWorkerFixtures } from '@variance-authority/playwright-test';

const test = base.extend<VarianceFixtures, VarianceWorkerFixtures>(varianceFixtures);

const PAGE = 'data:text/html,<button>Pay now</button>';

test('fixture', async ({ page, variance }) => {
  await page.goto(PAGE);
  await variance(page.getByRole('button'));
});

test('observe', async ({ page, varianceBaselines }, testInfo) => {
  await page.goto(PAGE);
  await observe(page, page.getByRole('button'), testInfo, { baselines: varianceBaselines });
});
