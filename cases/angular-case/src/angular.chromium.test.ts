import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SemanticNode, Snapshot } from '@variance-authority/core/format';
import { routeCollector, type RouteCollectorOptions } from '@variance-authority/route-collector';
import { unbuilt } from '../../unbuilt.mjs';

const CASE = fileURLToPath(new URL('..', import.meta.url));

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  unbuilt('\ncases/angular-case: skipped.\n  no browser — npx playwright install chromium\n');
}

type Mode = 'development' | 'production';

let built = '';
let server: Server | undefined;
let base = '';

beforeAll(async () => {
  if (!BROWSER_AVAILABLE) return;

  // Compiled by Angular's own compiler, because the names, files and lines read
  // below are ones it writes, and only it says when it leaves them out.
  built = mkdtempSync(join(tmpdir(), 'variance-angular-'));
  symlinkSync(join(CASE, 'node_modules'), join(built, 'node_modules'), 'dir');
  execFileSync(
    process.execPath,
    [
      join(CASE, 'node_modules/@angular/compiler-cli/bundles/src/bin/ngc.js'),
      '--project', join(CASE, 'fixture/tsconfig.json'),
      '--outDir', join(built, 'compiled'),
    ],
    { stdio: 'pipe' },
  );
  await Promise.all(
    (['development', 'production'] as const).map((mode) =>
      build({
        entryPoints: [join(built, 'compiled/main.js')],
        outdir: join(built, mode),
        bundle: true,
        splitting: true,
        format: 'esm',
        nodePaths: [join(CASE, 'node_modules'), join(CASE, '../../node_modules')],
        logLevel: 'error',
        // What Angular's build sets for production, where it also minifies.
        ...(mode === 'production' ? { minify: true, define: { ngDevMode: 'false' } } : {}),
      }),
    ),
  );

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
  { mode = 'development', ...options }: RouteCollectorOptions & { mode?: Mode } = {},
) {
  const planned = { subject: { id: 'route:page', kind: 'route' as const } };
  const plan = { subjects: [planned], notObserved: [], warnings: [] };
  const collector = await routeCollector({
    routes: { 'route:page': `${base}${page}?mode=${mode}` },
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

    expect(origin(page, 'opened-by-a-service')).toMatchObject({ createdBy: 'MenuHint', owners: ['MenuHint'] });
    expect(saying(menu, 'opened-by-a-service')).toBeUndefined();
  }, 60_000);

  it('refuses a page whose deferred block is loading, and records it when loading is what was declared', async () => {
    const refused = await capture('/loading');
    const declared = await recorded('/loading', { loading: ['route:page'] });

    expect(refused).toMatchObject({ ok: false, because: expect.stringMatching(/`route:page`.*@defer.*LoadingReport/s) });
    expect(origin(declared, 'Loading')).toMatchObject({ createdBy: 'LoadingReport' });
  }, 60_000);

  it('refuses a finished page declared as loading', async () => {
    const page = await recorded('/loaded');
    const declared = await capture('/loaded', { loading: ['route:page'], ready: { 'route:page': 'figure' } });

    expect(origin(page, 'Sales')).toMatchObject({ createdBy: 'ReportChart', owners: ['ReportChart', 'LoadedReport'] });
    expect(declared).toMatchObject({ ok: false, because: expect.stringContaining('declared as a loading-state capture') });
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
