import { test as base, expect } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

// The application lives under a path; what it asks the service for does not.
test.use({ varianceEvents: { origin: `http://localhost:${process.env.VA_PORT}/app/` } });

test('reads euros from an application under a path', async ({ page }) => {
  await page.goto('/app/?locale=de');
  await expect(page.getByTestId('quote')).toHaveText('1200 EUR');
});
