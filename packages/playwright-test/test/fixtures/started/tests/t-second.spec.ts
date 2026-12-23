import { REPORTING } from '../src/recorded.js';
import { test } from '../src/served.js';

test('is the second to use the server', async ({ page, server }) => {
  await page.setContent(`${REPORTING}${server}`);
});
