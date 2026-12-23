import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('reads a price again from the browser\'s cache', async ({ page }) => {
  await page.goto('/?locale=en');
  const sizes = await page.evaluate(async () => {
    const url = '/api/quote?locale=en&cached';
    await (await fetch(url)).text();
    await (await fetch(url, { cache: 'force-cache' })).text();
    return performance.getEntriesByName(new URL(url, location.href).href).map(({ transferSize }) => transferSize);
  });
  expect(sizes).toEqual([expect.any(Number), 0]);
  expect(sizes[0]).toBeGreaterThan(0);
});
