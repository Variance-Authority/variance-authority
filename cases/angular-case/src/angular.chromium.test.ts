import { existsSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { causesBetween, hashComponents } from '@variance-authority/core/attribute';
import type { SemanticNode, Snapshot } from '@variance-authority/core/format';
import { DEFAULT_STABILIZE, routeCollector, type RouteCollectorOptions } from '@variance-authority/route-collector';
import { unbuilt } from '../../unbuilt.mjs';
import { buildFixture, CASE, type Mode } from '../scripts/build.js';

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  unbuilt(
    '\ncases/angular-case: skipped.\n  no browser — npx playwright install chromium\n',
  );
}

let built = '';
let server: Server | undefined;
let base = '';

beforeAll(async () => {
  if (!BROWSER_AVAILABLE) return;

  built = await buildFixture();
  server = createServer((request, response) => {
    const [, mode, file] = /^\/(development|production)\/(.+\.js)$/.exec(request.url ?? '') ?? [];
    if (mode !== undefined && file !== undefined) {
      response.setHeader('content-type', 'text/javascript');
      response.end(readFileSync(join(built, mode, file)));
      return;
    }
    const asked = new URL(request.url ?? '/', 'http://localhost');
    response.setHeader('content-type', 'text/html');
    response.end(
      `<!doctype html><html><body><app-root></app-root>` +
        `<script type="module" src="/${asked.searchParams.get('mode')}/main.js"></script></body></html>`,
    );
  });
  await new Promise<void>((listening) => server?.listen(0, '127.0.0.1', listening));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 120_000);

afterAll(async () => {
  await new Promise((closed) => (server === undefined ? closed(undefined) : server.close(closed)));
  if (built !== '') rmSync(built, { recursive: true, force: true });
});

/** One page of the fixture, read by the collector an operator configures. */
async function capture(
  page: string,
  { mode = 'development', edited = false, ...options }: RouteCollectorOptions & { mode?: Mode; edited?: boolean } = {},
) {
  const planned = { subject: { id: 'route:page', kind: 'route' as const } };
  const plan = { subjects: [planned], notObserved: [], warnings: [] };
  const collector = await routeCollector({
    routes: { 'route:page': `${base}${page}?mode=${mode}${edited ? '&edited' : ''}` },
    suspenseTimeoutMs: 400,
    ...options,
  })({
    config: { viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' }, fonts: [] },
    plan,
  });
  try {
    return await collector.collect(planned);
  } finally {
    await collector.close();
  }
}

async function recorded(...asked: Parameters<typeof capture>): Promise<Snapshot> {
  const collected = await capture(...asked);
  if (!collected.ok) throw new Error(collected.because);
  if (collected.snapshot === undefined) throw new Error('collected no snapshot');
  // What the reading was recorded with, whether the page or its framework said it.
  const diagnostics = [...(collected.snapshot.diagnostics ?? []), ...(collected.diagnostics ?? [])];
  return { ...collected.snapshot, diagnostics };
}

function* walk(node: SemanticNode): Generator<SemanticNode> {
  yield node;
  for (const child of node.children) yield* walk(child);
}

function saying(snapshot: Snapshot, words: string): SemanticNode | undefined {
  return [...walk(snapshot.root)].find(({ text }) => text === words);
}

/** How far down the page the element around a text starts. */
function topOf(snapshot: Snapshot, words: string): number {
  const around = [...walk(snapshot.root)].find(({ children }) => children.some(({ text }) => text === words));
  return around?.rect?.y ?? NaN;
}

/** Who wrote a node, where, and what encloses it, innermost first. */
function origin(snapshot: Snapshot, words: string) {
  const { createdBy, source, owners } = saying(snapshot, words)?.provenance ?? {};
  return { createdBy, file: source?.file, line: source?.line, owners: owners?.map(({ name }) => name) };
}

const lineOf = (file: string, text: string) =>
  readFileSync(join(CASE, 'fixture', file), 'utf8').split('\n').findIndex((line) => line.includes(text)) + 1;

const codes = ({ diagnostics }: Snapshot) => (diagnostics ?? []).map(({ code }) => code);

describe.skipIf(!BROWSER_AVAILABLE)('an Angular page in development', () => {
  it('names the component that wrote a node, those enclosing it, and its file', async () => {
    const page = await recorded('/shop');

    expect(origin(page, 'Lamp')).toEqual({
      createdBy: 'ProductCard',
      file: 'product-card.ts',
      line: lineOf('product-card.ts', 'class ProductCard'),
      owners: ['ProductCard', 'ShopPage'],
    });
    expect(codes(page)).toEqual([]);
  }, 60_000);

  it('tells the author of projected content and of a passed template from the component around it', async () => {
    const page = await recorded('/shop');

    const author = { createdBy: 'ShopPage', file: 'shop-page.ts', line: lineOf('shop-page.ts', 'class ShopPage') };
    expect(origin(page, 'In stock')).toEqual({ ...author, owners: ['ProductCard', 'ShopPage'] });
    expect(origin(page, '10 EUR')).toEqual({ ...author, owners: ['PriceTable', 'ShopPage'] });
  }, 60_000);

  it('reads an overlay with the subject that opened it, and not with its neighbour', async () => {
    const menu = await recorded('/shop', { roots: ['#navigation'] });
    const products = await recorded('/shop', { roots: ['#products'] });

    for (const overlay of ['Lamps', 'Offers']) {
      expect(origin(menu, overlay)).toMatchObject({ createdBy: 'NavMenu', owners: ['NavMenu', 'ShopPage'] });
      expect(saying(products, overlay)).toBeUndefined();
    }
    expect(origin(menu, 'opened-from-the-menu')).toMatchObject({
      createdBy: 'MenuHint',
      owners: ['MenuHint', 'NavMenu', 'ShopPage'],
    });
    expect(saying(products, 'opened-from-the-menu')).toBeUndefined();
  }, 60_000);

  it('reads an overlay nothing on the page opened with a subject that holds the application', async () => {
    const page = await recorded('/shop', { roots: ['app-root'] });
    const menu = await recorded('/shop', { roots: ['#navigation'] });

    expect(origin(page, 'opened-by-a-service')).toMatchObject({ createdBy: 'HelpDialog', owners: ['HelpDialog'] });
    expect(origin(page, 'opened-from-the-dialog')).toMatchObject({ owners: ['MenuHint', 'HelpDialog'] });
    for (const overlay of ['opened-by-a-service', 'opened-from-the-dialog']) {
      expect(saying(menu, overlay)).toBeUndefined();
    }
  }, 60_000);

  it('reads a dialog a service opened with its own application, when the page holds two', async () => {
    const shop = await recorded('/shop-and-chat', { roots: ['app-root'] });
    const refused = await capture('/shop-and-chat', { roots: ['app-chat'] });
    const chat = await recorded('/shop-and-chat', { roots: ['app-chat'], loading: ['route:page'] });

    expect(origin(shop, 'opened-by-a-service')).toMatchObject({ createdBy: 'HelpDialog' });
    expect(saying(shop, 'Connecting')).toBeUndefined();
    expect(refused).toMatchObject({ ok: false, because: expect.stringMatching(/@defer.*ChatDialog/s) });
    expect(origin(chat, 'Connecting')).toMatchObject({ createdBy: 'ChatDialog' });
    expect(saying(chat, 'opened-by-a-service')).toBeUndefined();
  }, 60_000);

  it('reads an element a component moved out of the page with the subject that holds the component', async () => {
    const menu = await recorded('/shop', { roots: ['#navigation'] });
    const products = await recorded('/shop', { roots: ['#products'] });

    expect(origin(menu, 'moved-by-the-drawer')).toMatchObject({
      createdBy: 'SideDrawer',
      owners: ['SideDrawer', 'NavMenu', 'ShopPage'],
    });
    expect(origin(menu, 'moved-with-the-toast')).toMatchObject({
      createdBy: 'SavedToast',
      owners: ['SavedToast', 'NavMenu', 'ShopPage'],
    });
    for (const moved of ['moved-by-the-drawer', 'moved-with-the-toast']) expect(saying(products, moved)).toBeUndefined();
  }, 60_000);

  it('names the component that changed, and not the one it pushed down the page', async () => {
    const before = await recorded('/shop');
    const after = await recorded('/shop', { edited: true });

    expect(topOf(after, '10 EUR')).toBeGreaterThan(topOf(before, '10 EUR'));
    expect(causesBetween(hashComponents(before), hashComponents(after))).toEqual(['ProductCard']);
  }, 60_000);

  it('refuses a page whose deferred block is loading, and records it when loading is what was declared', async () => {
    const refused = await capture('/loading');
    const declared = await recorded('/loading', { loading: ['route:page'] });

    expect(refused).toMatchObject({ ok: false, because: expect.stringMatching(/`route:page`.*@defer.*LoadingReport/s) });
    expect(origin(declared, 'Loading')).toMatchObject({ createdBy: 'LoadingReport' });
  }, 60_000);

  it.each([
    ['at the top of an overlay', '/loading-in-an-overlay', 'OverlayReport'],
    ['in a shadow root', '/loading-in-a-shadow-root', 'ShadowPanel'],
  ])('refuses a page whose deferred block is loading %s', async (_where, page, author) => {
    const refused = await capture(page);
    const declared = await recorded(page, { loading: ['route:page'] });

    expect(refused).toMatchObject({ ok: false, because: expect.stringMatching(new RegExp(`@defer.*${author}`, 's')) });
    expect(origin(declared, 'Loading')).toMatchObject({ createdBy: author });
  }, 60_000);

  it('refuses a finished page declared as loading', async () => {
    const page = await recorded('/loaded');
    const declared = await capture('/loaded', { loading: ['route:page'], ready: { 'route:page': 'figure' } });

    expect(origin(page, 'Sales')).toMatchObject({ createdBy: 'ReportChart', owners: ['ReportChart', 'LoadedReport'] });
    expect(declared).toMatchObject({ ok: false, because: expect.stringContaining('declared as a loading-state capture') });
  }, 60_000);

  it('says when the clock a capture holds still is what keeps a block from opening', async () => {
    const held = await capture('/timed');
    const running = await recorded('/timed', { stabilize: DEFAULT_STABILIZE.filter((id) => id !== 'freeze-clock') });

    expect(held).toMatchObject({ ok: false, because: expect.stringContaining('`freeze-clock` holds still') });
    expect(origin(running, 'Sales')).toMatchObject({ createdBy: 'ReportChart' });
  }, 60_000);

  it('records a block that waits for the visitor as a finished page', async () => {
    const page = await recorded('/waiting-for-a-click');

    expect(origin(page, 'Show')).toMatchObject({ createdBy: 'IdleReport' });
  }, 60_000);
});

describe.skipIf(!BROWSER_AVAILABLE)('an Angular page in production', () => {
  it('reads the page in full, names nothing, and says which build setting would name it', async () => {
    const page = await recorded('/shop', { mode: 'production' });

    expect(['Lamp', 'In stock', '10 EUR', 'Lamps', 'opened-by-a-service'].filter((words) => !saying(page, words))).toEqual([]);
    expect([...walk(page.root)].filter(({ provenance }) => provenance !== undefined)).toEqual([]);
    expect(page.diagnostics).toEqual([
      expect.objectContaining({ code: 'angular-names-absent', message: expect.stringContaining('optimization') }),
    ]);
  }, 60_000);
});
