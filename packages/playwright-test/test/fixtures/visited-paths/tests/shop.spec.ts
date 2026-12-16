import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test as base, type Page } from '@playwright/test';
import { varianceFixtures, type VarianceFixtures, type VarianceWorkerFixtures } from '@variance-authority/playwright-test';
import { executionCollectorSource, testSelectionProbes } from '@variance-authority/sense/journal';
import { withoutCollectorImport } from '../../../../../sense/dist/test-selection/collector-import.js';

const test = base.extend<VarianceFixtures, VarianceWorkerFixtures>(varianceFixtures);

// The page an instrumented build serves at every path of one origin.
const file = fileURLToPath(new URL('../src/shop.js', import.meta.url));
const probed = withoutCollectorImport(testSelectionProbes({ root: fileURLToPath(new URL('../../../../../..', import.meta.url)) })
  .transform.handler(readFileSync(file, 'utf8'), file)!
  .code);
const PAGE = `<script>{${executionCollectorSource()}}</script>
<script>${probed}</script>
<button id="open" onclick="shop.open()">Open</button>
<button id="list" onclick="shop.toList()">List</button>
<button id="pay" onclick="shop.toPay()">Pay</button>`;

const serve = (page: Page) => page.route('http://shop.test/**', (route) => route.fulfill({ contentType: 'text/html', body: PAGE }));

test('moves inside one document', async ({ page }) => {
  await serve(page);
  await page.goto('http://shop.test/?token=in-the-first-query');
  await page.click('#open');
  await page.click('#list');
  await page.click('#pay');
});

test('loads a document at each path, and comes back', async ({ page }) => {
  await serve(page);
  await page.goto('http://shop.test/');
  await page.click('#open');
  await page.goto('http://shop.test/orders/4711');
  await page.click('#pay');
  await page.goto('http://shop.test/');
});

test('opens no page of an origin', async ({ page }) => {
  await page.setContent(PAGE.replace('shop.toList()', 'shop.open()'));
  await page.click('#list');
});
