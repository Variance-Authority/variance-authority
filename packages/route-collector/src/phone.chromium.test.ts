import { createServer, type Server } from 'node:http';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { routeCollector, type Plan } from './index.js';

/** One page read by a collector that opens it as a desktop, and by one that opens it as a phone. */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

/** Writes what it was opened as into its markup, where the document carries it. */
const page = (meta: string): string => `<!doctype html><html><head>${meta}</head><body><main id="app"><p></p><script>
  const coarse = matchMedia('(pointer: coarse)').matches;
  document.querySelector('p').textContent = 'coarse:' + coarse + ' width:' + document.documentElement.clientWidth;
</script></main></body></html>`;

const PLAN: Plan = {
  subjects: [{ subject: { id: 'page/home', kind: 'route' } }],
  notObserved: [],
  warnings: [],
};

const VIEWPORT = { width: 412, height: 839, deviceScaleFactor: 2.625, colorScheme: 'light' } as const;

let server: Server | undefined;
let base = '';

beforeAll(async () => {
  if (!BROWSER_AVAILABLE) return;
  server = createServer((request, response) => {
    const meta = request.url === '/fitted' ? '<meta name="viewport" content="width=device-width, initial-scale=1">' : '';
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(meta));
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  base = `http://127.0.0.1:${address === null || typeof address === 'string' ? 0 : address.port}`;
});

afterAll(async () => {
  server?.closeAllConnections();
  if (server !== undefined) await new Promise<void>((resolve) => server!.close(() => resolve()));
});

async function read(path: string, device: { isMobile?: boolean; hasTouch?: boolean }): Promise<string> {
  const collector = await routeCollector({ routes: { 'page/home': `${base}${path}` }, roots: ['#app'], ...device })({
    config: { viewport: VIEWPORT },
    plan: PLAN,
  });
  try {
    const planned = (await collector.plan()).subjects[0]!;
    const observed = await collector.collect(planned);
    if (!observed.ok) throw new Error(observed.reason);
    return observed.document!.html;
  } finally {
    await collector.close();
  }
}

const chromium_ = BROWSER_AVAILABLE ? describe : describe.skip;

if (!BROWSER_AVAILABLE) {
  console.warn('\npackages/route-collector (phone): skipped.\n  no browser — npx playwright install chromium\n');
}

chromium_('a route opened as a phone', () => {
  it('has a touch screen and obeys the page’s viewport meta tag', async () => {
    const phone = { isMobile: true, hasTouch: true };

    expect(await read('/fitted', phone)).toContain('coarse:true width:412');
    // Without the tag a phone lays the page out at 980 and zooms out.
    expect(await read('/unfitted', phone)).toContain('coarse:true width:980');
  }, 60_000);

  it('is a desktop page of the same size when neither option is given', async () => {
    expect(await read('/unfitted', {})).toContain('coarse:false width:412');
  }, 60_000);
});
