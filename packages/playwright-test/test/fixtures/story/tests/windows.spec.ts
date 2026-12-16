import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import { PAGE, test } from './shop-page.js';

// A served application that opens windows of its own. One server answers at two
// origins, `127.0.0.1` and `localhost`: a document hands what it ran to the next
// one of its own origin, and not to one of another. The page keeps the browser's
// `window.open` first: the application declares an `open` of its own over it.
const OPENING = `<script>const openWindow = window.open;</script>
${PAGE}
<a id="link" href="/checkout" target="_blank">Link</a>
<button id="script" onclick="openWindow('/checkout')">Script</button>
<button id="redirected" onclick="openWindow('/moved')">Redirected</button>`;

let server: Server;
const at = (host: string, path = '/') => `http://${host}:${(server.address() as AddressInfo).port}${path}`;

test.beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url === '/moved') response.writeHead(302, { location: '/checkout' }).end();
    else response.writeHead(200, { 'content-type': 'text/html' }).end(OPENING);
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
});
test.afterAll(() => new Promise((resolve) => server.close(resolve)));

/** The window the page opens when `button` is clicked. */
async function opened(page: Page, button: string): Promise<Page> {
  await page.goto(at('127.0.0.1'));
  const [window] = await Promise.all([page.waitForEvent('popup'), page.click(button)]);
  return window;
}

test('pays in a window a link opened', async ({ page }) => {
  const window = await opened(page, '#link');
  await window.click('#pay');
});

test('pays in a window a script opened', async ({ page }) => {
  const window = await opened(page, '#script');
  await window.click('#pay');
});

test('pays in a window whose address redirects', async ({ page }) => {
  const window = await opened(page, '#redirected');
  await window.click('#pay');
});

test('pays in a window whose document the next one took over from', async ({ page }) => {
  const window = await opened(page, '#link');
  await window.click('#choose');
  await window.goto(at('127.0.0.1', '/again'));
  await window.click('#pay');
});

test('pays in a window whose document another origin replaced', async ({ page }) => {
  const window = await opened(page, '#link');
  await window.click('#choose');
  await window.goto(at('localhost'));
  await window.click('#pay');
});
