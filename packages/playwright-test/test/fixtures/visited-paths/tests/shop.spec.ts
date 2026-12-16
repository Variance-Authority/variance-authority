import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test as base, expect, type Page, type Route } from '@playwright/test';
import { varianceFixtures, type VarianceFixtures, type VarianceWorkerFixtures } from '@variance-authority/playwright-test';
import { executionCollectorSource, testSelectionProbes } from '@variance-authority/sense/journal';
import { withoutCollectorImport } from '../../../../../sense/dist/test-selection/collector-import.js';

const test = base.extend<VarianceFixtures, VarianceWorkerFixtures>(varianceFixtures);

// The page an instrumented build serves at every path of one origin.
const file = fileURLToPath(new URL('../src/shop.js', import.meta.url));
const probed = withoutCollectorImport(testSelectionProbes({ root: fileURLToPath(new URL('../../../../../..', import.meta.url)) })
  .transform.handler(readFileSync(file, 'utf8'), file)!
  .code);
const APPLICATION = `{${executionCollectorSource()}}\n${probed}`;
const BUTTONS = `<button id="open" onclick="shop.open()">Open</button>
<button id="list" onclick="shop.toList()">List</button>
<button id="pay" onclick="shop.toPay()">Pay</button>`;
const PAGE = `<script>${APPLICATION}</script>\n${BUTTONS}`;

const html = (route: Route, body: string) => route.fulfill({ contentType: 'text/html', body });
const serve = (page: Page) => page.route('http://shop.test/**', (route) => html(route, PAGE));
/** A page that goes on to `to` by itself once it has loaded. */
const sendsTo = (to: string, body = '') => `${body}<script>onload = () => { location.href = ${JSON.stringify(to)}; };</script>`;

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

test('follows a link to a page whose scripts are still loading', async ({ page }) => {
  let loaded = () => {};
  const scripts = new Promise<void>((resolve) => { loaded = resolve; });
  await page.route('http://shop.test/**', (route) => html(route, `<script type="module" src="${new URL(route.request().url()).pathname}app.js"></script>
<a id="to" href="/b" onclick="shop.open()">To b</a>${BUTTONS}`));
  await page.route('http://shop.test/app.js', (route) => route.fulfill({ contentType: 'text/javascript', body: APPLICATION }));
  await page.route('http://shop.test/bapp.js', async (route) => {
    await scripts;
    await route.fulfill({ contentType: 'text/javascript', body: APPLICATION });
  });
  await page.goto('http://shop.test/');
  await page.click('#to', { noWaitAfter: true });
  await expect(page).toHaveURL('http://shop.test/b');
  loaded();
  await page.waitForLoadState('load');
  await page.click('#pay');
});

test('is sent through pages that send it on', async ({ page }) => {
  await serve(page);
  await page.route('http://shop.test/login', (route) => html(route, sendsTo('http://accounts.test/authorize', PAGE)));
  await page.route('http://accounts.test/**', (route) => html(route, sendsTo('http://shop.test/callback')));
  await page.goto('http://shop.test/');
  await page.evaluate(() => { location.href = '/login'; });
  await page.waitForURL('**/callback');
  await page.click('#open');
});

test('moves twice in a page with no collector', async ({ page }) => {
  await page.route('http://shop.test/**', (route) => html(route, `<button id="go" onclick="history.pushState({}, '', '/a'); history.pushState({}, '', '/b')">Go</button>`));
  await page.goto('http://shop.test/');
  await page.click('#go');
});

test('moves in a browser without the Navigation API', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(globalThis, 'navigation', { value: undefined }));
  await serve(page);
  await page.goto('http://shop.test/');
  await page.click('#open');
  await page.click('#pay');
});

test.describe('retried', () => {
  test.describe.configure({ retries: 1 });
  // First, so that the worker retrying it goes on to a page with a collector.
  test('passes the second time with no page opened', async ({ page }, testInfo) => {
    if (testInfo.retry === 1) return;
    await serve(page);
    await page.goto('http://shop.test/');
    expect(testInfo.retry).toBe(1);
  });
  test('passes the second time', async ({ page }, testInfo) => {
    await serve(page);
    await page.goto('http://shop.test/');
    await page.click(testInfo.retry === 0 ? '#list' : '#open');
    expect(testInfo.retry).toBe(1);
  });
});
