import { expect, test } from './worker-page.mjs';

test('is the second on the shared page', async ({ page }) => {
  // It asks for nothing: charged to the test before it alone, an edit to the
  // line that answered would leave this file out.
  await expect(page.getByTestId('quote')).toHaveText('1200 EUR');
});
