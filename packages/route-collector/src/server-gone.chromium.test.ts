import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { routeCollector, type Collector, type Plan, type RouteCollectorOptions } from './index.js';

/**
 * A run whose server refuses the connection.
 *
 * An application nobody started is the operator's to fix, and no route can be
 * read, so the run ends with an error that says so. A server that answered and
 * then stopped, or one address of several, costs only the routes on it.
 */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/route-collector (server gone): skipped, no browser — npx playwright install chromium\n',
  );
}

const PAGE = '<!doctype html><html><body><main id="app"><h1>Checkout</h1></main></body></html>';

let root = '';
const open: Server[] = [];

async function listen(
  body = PAGE,
  redirects: Readonly<Record<string, string>> = {},
): Promise<{ readonly base: string; readonly stop: () => Promise<void> }> {
  const server = createServer((request, response) => {
    const location = redirects[request.url ?? ''];
    if (location !== undefined) {
      response.writeHead(302, { location }).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
  });
  open.push(server);
  await new Promise<void>((settle) => server.listen(0, '127.0.0.1', settle));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('the server has no port');
  return {
    base: `http://127.0.0.1:${address.port}`,
    stop: async () => {
      server.closeAllConnections();
      await new Promise<void>((settle) => server.close(() => settle()));
    },
  };
}

/** An address that had a server and has none now, so the connection is refused. */
async function deadAddress(): Promise<string> {
  const { base, stop } = await listen();
  await stop();
  return base;
}

function collectorOver(
  routes: Readonly<Record<string, string>>,
  options: Partial<RouteCollectorOptions> = {},
): Promise<Collector> {
  const plan: Plan = {
    subjects: Object.keys(routes).map((id) => ({ subject: { id, kind: 'route' } })),
    notObserved: [],
    warnings: [],
  };
  return routeCollector({ routes, roots: ['#app'], ...options })({
    config: { viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' } },
    plan,
  });
}

const route = (id: string) => ({ subject: { id, kind: 'route' as const } });
const recorded = () => ({ tests: { root, coverageFile: join(root, 'coverage.bin') } });

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'variance-server-gone-'));
});

afterAll(async () => {
  for (const server of open) {
    server.closeAllConnections();
    if (server.listening) await new Promise<void>((settle) => server.close(() => settle()));
  }
  await rm(root, { recursive: true, force: true });
});

const chromium_ = BROWSER_AVAILABLE ? describe : describe.skip;

chromium_('a run whose server refuses the connection', () => {
  it('ends with an error the operator can act on when nothing listens at the address', async () => {
    const base = await deadAddress();

    await expect(collectorOver({ home: `${base}/`, cart: `${base}/cart` })).rejects.toMatchObject({
      varianceOperatorError: true,
      message: expect.stringContaining(`nothing is listening at ${base}`),
    });
  }, 60_000);

  it('ends with the same error when the run records tests', async () => {
    const base = await deadAddress();
    const collector = await collectorOver({ home: `${base}/`, cart: `${base}/cart` }, recorded());
    const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    try {
      await expect(collector.collect(route('home'))).rejects.toMatchObject({
        varianceOperatorError: true,
        message: expect.stringContaining(`nothing is listening at ${base}`),
      });
      await collector.close();
      // Nothing was loaded, so the run has no ground to blame the build.
      expect(said.mock.calls.map(([text]) => text)).toEqual([]);
    } finally {
      said.mockRestore();
    }
  }, 60_000);

  it('ends with the same error when the server stops before a second worker opens', async () => {
    const { base, stop } = await listen();
    const collector = await collectorOver({ home: `${base}/`, cart: `${base}/cart` });

    try {
      await stop();
      await expect(collector.openWorker!()).rejects.toMatchObject({
        varianceOperatorError: true,
        message: expect.stringContaining(`nothing is listening at ${base}`),
      });
    } finally {
      await collector.close();
    }
  }, 60_000);

  it.each([
    ['a run', () => ({})],
    ['a run that records tests', recorded],
  ])('records each route left alone when the server stops partway through %s', async (_, options) => {
    const { base, stop } = await listen();
    const collector = await collectorOver({ home: `${base}/`, cart: `${base}/cart`, help: `${base}/help` }, options());

    try {
      expect((await collector.collect(route('home'))).ok).toBe(true);
      await stop();

      for (const id of ['cart', 'help']) {
        expect(await collector.collect(route(id))).toMatchObject({
          ok: false,
          because: expect.stringContaining(`${base}/${id}`),
        });
      }
    } finally {
      await collector.close();
    }
  }, 60_000);

  it('records a route alone when only its own address is down', async () => {
    const down = await deadAddress();
    const { base } = await listen();
    const collector = await collectorOver({ docs: `${down}/`, home: `${base}/` }, recorded());

    try {
      expect(await collector.collect(route('docs'))).toMatchObject({
        ok: false,
        because: expect.stringContaining(down),
      });
      expect((await collector.collect(route('home'))).ok).toBe(true);
    } finally {
      await collector.close();
    }
  }, 60_000);

  it('records a route alone when a server that answers sends it to an address that is down', async () => {
    const down = await deadAddress();
    const { base } = await listen(PAGE, { '/account': `${down}/login` });
    const collector = await collectorOver({ account: `${base}/account`, home: `${base}/` }, recorded());

    try {
      expect(await collector.collect(route('account'))).toMatchObject({
        ok: false,
        because: expect.stringContaining(`${base}/account`),
      });
      expect((await collector.collect(route('home'))).ok).toBe(true);
    } finally {
      await collector.close();
    }
  }, 60_000);

  it('records a route alone when its server listed the sitemap and then stopped', async () => {
    const { base, stop } = await listen('<urlset><url><loc>/cart</loc></url></urlset>');
    const collector = await collectorOver({}, { routes: undefined, sitemap: `${base}/sitemap.xml`, ...recorded() });

    try {
      const [cart] = (await collector.plan()).subjects;
      await stop();
      expect(await collector.collect(cart!)).toMatchObject({
        ok: false,
        because: expect.stringContaining(`${base}/cart`),
      });
    } finally {
      await collector.close();
    }
  }, 60_000);
});
