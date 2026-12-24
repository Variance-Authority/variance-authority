import { REPORTING } from '../src/recorded.js';
import { test } from '../src/served.js';

test('is the first to use the server', async ({ page, server }) => {
  await page.setContent(`${REPORTING}${server}`);
});
