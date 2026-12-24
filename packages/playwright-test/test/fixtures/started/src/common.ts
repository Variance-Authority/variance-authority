import { REPORTING, test } from './recorded.js';

/** A test a spec takes from here, so Playwright gives this file as the test's own. */
export function common(): void {
  test('opens a page for whichever spec asks', async ({ page }) => {
    await page.setContent(REPORTING);
  });
}
