import { createServer, type Server } from 'node:http';
import type { RenderDocument } from '@variance-authority/core/format';
import { requireEngines } from '@variance-authority/playwright/engines';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { routeCollector, type Plan } from './index.js';

/** One page read by a collector that opens it as a desktop, and by one that opens it as a phone. */

const BROWSER_AVAILABLE = requireEngines(['chromium']).length > 0;

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/route-collector (phone): skipped, no browser — npx playwright install chromium\n',
  );
}

/** Writes what it was opened as into its markup, where the document carries it. */
const page = (meta: string, content: string): string => `<!doctype html><html><head>${meta}</head><body><main id="app"><p></p>${content}<script>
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
    const meta = request.url === '/unfitted' ? '' : '<meta name="viewport" content="width=device-width, initial-scale=1">';
    const content = request.url === '/overflowing' ? '<div style="width:700px;height:10px"></div>' : '';
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(meta, content));
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  base = `http://127.0.0.1:${address === null || typeof address === 'string' ? 0 : address.port}`;
});

afterAll(async () => {
  server?.closeAllConnections();
  if (server !== undefined) await new Promise<void>((resolve) => server!.close(() => resolve()));
});

async function read(path: string, device: { isMobile?: boolean; hasTouch?: boolean }): Promise<RenderDocument> {
  const collector = await routeCollector({ routes: { 'page/home': `${base}${path}` }, roots: ['#app'], ...device })({
    config: { viewport: VIEWPORT },
    plan: PLAN,
  });
  try {
    const planned = (await collector.plan()).subjects[0]!;
    const observed = await collector.collect(planned);
    if (!observed.ok) throw new Error(observed.reason);
    return observed.document!;
  } finally {
    await collector.close();
  }
}

const chromium_ = BROWSER_AVAILABLE ? describe : describe.skip;

chromium_('a route opened as a phone', () => {
  const phone = { isMobile: true, hasTouch: true };

  it.each(['/fitted', '/overflowing'])('has a touch screen and obeys the viewport meta tag of %s', async (path) => {
    const document = await read(path, phone);
    expect(document.html).toContain('coarse:true width:412');
    expect(document.viewport).toEqual(VIEWPORT);
  }, 60_000);

  it('is painted at the 980 px a phone lays a page without the tag out at, not at the screen’s width', async () => {
    const document = await read('/unfitted', phone);
    expect(document.html).toContain('coarse:true width:980');
    expect(document.viewport).toEqual({ ...VIEWPORT, width: 980, height: 1995 });
  }, 60_000);

  it('is a desktop page of the same size when neither option is given', async () => {
    const document = await read('/unfitted', {});
    expect(document.html).toContain('coarse:false width:412');
    expect(document.viewport).toEqual(VIEWPORT);
  }, 60_000);
});
