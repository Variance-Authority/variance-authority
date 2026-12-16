import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { test as base, expect, type Page } from '@playwright/test';
import { varianceFixtures, type VarianceFixtures, type VarianceWorkerFixtures } from '@variance-authority/playwright-test';
import { executionCollectorSource, testSelectionProbes } from '@variance-authority/sense/journal';
import { withoutCollectorImport } from '../../../../../sense/dist/test-selection/collector-import.js';

const test = base.extend<VarianceFixtures, VarianceWorkerFixtures>(varianceFixtures);

// The page an instrumented build serves, by a server that answers its endpoints:
// who answered is the browser's word, so a routed page cannot stand in for it.
const file = fileURLToPath(new URL('../src/cart.js', import.meta.url));
const probed = withoutCollectorImport(testSelectionProbes({ root: fileURLToPath(new URL('../../../../../..', import.meta.url)) })
  .transform.handler(readFileSync(file, 'utf8'), file)!
  .code);
const PAGE = `<body><script>{${executionCollectorSource()}}\n${probed}</script>`;
const WORKER = `
addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) => event.waitUntil(clients.claim()));
addEventListener('fetch', (event) => {
  if (event.request.url.endsWith('/api/offline')) event.respondWith(new Response('offline'));
});`;

/** A server of the application, or of another origin it calls. */
function serving(): Server {
  return createServer((request, response) => {
    response.setHeader('access-control-allow-origin', '*');
    const { pathname } = new URL(request.url!, 'http://localhost');
    if (pathname === '/') return void response.setHeader('content-type', 'text/html').end(PAGE);
    if (pathname === '/worker.js') return void response.setHeader('content-type', 'text/javascript').end(WORKER);
    if (pathname === '/api/currencies') response.setHeader('cache-control', 'max-age=600');
    if (pathname === '/api/moved') return void response.writeHead(302, { location: '/api/price' }).end();
    response.end(`served ${pathname}`);
  });
}

const [application, elsewhere] = [serving(), serving()];
const originOf = (server: Server) => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

test.beforeAll(async () => {
  for (const server of [application, elsewhere]) await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});
test.afterAll(() => {
  for (const server of [application, elsewhere]) {
    server.closeAllConnections();
    server.close();
  }
});

type Asked = readonly [url: string, options?: { readonly method?: string }];
const shows = async (page: Page, ...asked: Asked[]) => {
  await page.goto(`${originOf(application)}/`);
  await page.evaluate((all) => void (globalThis as unknown as { cart: { show: (...asked: unknown[]) => void } }).cart.show(...all), asked);
  await expect(page.locator('body')).toContainText('shown');
};

test('asks a mocked endpoint and a served one', async ({ page }) => {
  await page.route('**/api/cart**', (route) => route.fulfill({ body: 'mocked' }));
  await shows(page, ['/api/cart?token=in-the-query'], ['/api/price#in-the-hash'], ['/api/price', { method: 'POST' }], ['/api/price']);
});

test('asks by XHR', async ({ page }) => {
  await page.goto(`${originOf(application)}/`);
  await page.evaluate(() => (globalThis as unknown as { cart: { showByXhr: (url: string) => void } }).cart.showByXhr('/api/price'));
  await expect(page.locator('body')).toContainText('shown');
});

// No route here: a browser with one answers nothing from its cache.
test('asks again for what the browser holds', async ({ page }) => {
  await shows(page, ['/api/currencies'], ['/api/currencies'], ['/api/currencies']);
});

test('asks an endpoint that sends it on', async ({ page }) => {
  await shows(page, ['/api/moved']);
});

test('logs in and leaves', async ({ page }) => {
  await page.goto(`${originOf(application)}/`);
  await page.evaluate(() => void fetch('/api/login', { method: 'POST' }).then(({ ok }) => { if (ok) location.assign('/?in'); }));
  await page.waitForURL('**/?in');
});

test('asks another origin', async ({ page }) => {
  await shows(page, [`${originOf(elsewhere)}/api/track`]);
});

test('asks an endpoint that never answers', async ({ page }) => {
  await page.route('**/api/cart', (route) => route.abort());
  await shows(page, ['/api/cart']);
});

test('asks an endpoint a service worker answers', async ({ page }) => {
  await page.goto(`${originOf(application)}/`);
  await page.evaluate(async () => {
    const controlled = new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve));
    await navigator.serviceWorker.register('/worker.js');
    await controlled;
  });
  await shows(page, ['/api/offline']);
});

test.describe('retried', () => {
  test.describe.configure({ retries: 1 });
  test('passes the second time', async ({ page }, testInfo) => {
    await shows(page, [testInfo.retry === 0 ? '/api/first-attempt' : '/api/last-attempt']);
    expect(testInfo.retry).toBe(1);
  });

  test('asks nothing the second time', async ({ page }, testInfo) => {
    await shows(page, ...(testInfo.retry === 0 ? [['/api/first-attempt'] as const] : []));
    expect(testInfo.retry).toBe(1);
  });
});
