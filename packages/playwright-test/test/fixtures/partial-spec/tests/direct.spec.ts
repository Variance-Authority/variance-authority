import { test } from '@playwright/test';
import { createVariance } from '@variance-authority/playwright-test';
import { entering } from '../src/recorded.js';

// The same two crossings, recorded by the additive helper: no fixture of ours
// runs in this spec, so nothing but the helper can say what it declares.
for (const module of ['adding', 'removing'] as const) {
  test(`observes ${module}`, async ({ page }, testInfo) => {
    await page.setContent(`<main>${module}</main>${entering(module)}`);
    const session = await createVariance(page, testInfo, { tests: true });
    await session.observe(page.locator('main'));
    await session.close();
  });
}
