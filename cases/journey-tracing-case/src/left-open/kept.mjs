// A page a helper opens once and never closes. The first spec to need it opens
// it, and a later spec of that worker finds it made.
import { test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

export { expect } from '@playwright/test';

export const test = base.extend(varianceFixtures);

let kept;

export async function keptPage(browser, baseURL) {
  if (kept === undefined) {
    kept = await browser.newPage({ baseURL });
    await kept.goto('/?locale=de');
  }
  return kept;
}
