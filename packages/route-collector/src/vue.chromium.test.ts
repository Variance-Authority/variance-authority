import { existsSync, rmSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { chromium } from 'playwright';
import { build, createServer, preview, type PreviewServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { SemanticNode } from '@variance-authority/core/format';
import { routeCollector, type Collected, type Collector, type Plan, type RouteCollectorOptions } from './index.js';
import { REPO, writeVueApp } from './vue.fixture.js';

/**
 * A Vue 3 application, captured through the collector an operator configures.
 *
 * Both builds are read, because they leave different things on the page: a
 * development build marks every element and names every file, a production build
 * does neither, and the components have to be named from what is left.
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
    '\npackages/route-collector (vue): skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
}

const PLAN: Plan = {
  subjects: [{ subject: { id: 'page/app', kind: 'route' } }],
  notObserved: [],
  warnings: [],
};

const collectors: Collector[] = [];
let root = '';
let dev: ViteDevServer | undefined;
let built: PreviewServer | undefined;
const base = { development: '', production: '' };

function* walk(node: SemanticNode): Generator<SemanticNode> {
  yield node;
  for (const child of node.children) yield* walk(child);
}

function addressOf(server: ViteDevServer | PreviewServer): string {
  const address = server.httpServer?.address();
  if (address === null || address === undefined || typeof address === 'string') throw new Error('no port');
  return `http://127.0.0.1:${address.port}/`;
}

beforeAll(async () => {
  if (!BROWSER_AVAILABLE) return;
  root = writeVueApp();
  const shared = { root, configFile: join(root, 'vite.config.mjs'), logLevel: 'silent' as const };

  dev = await createServer({
    ...shared,
    // Unwatched: macOS can report the files written above seconds later, and Vite
    // would reload the page under the capture.
    server: { port: 0, host: '127.0.0.1', watch: null, fs: { allow: [root, REPO] } },
    cacheDir: join(root, '.vite-cache'),
  });
  await dev.listen();
  // Warmed before a browser arrives: Vite reloads the page once it has
  // prebundled an application's dependencies.
  for (const entry of ['main.js', 'slow.js', 'both.jsx']) await dev.warmupRequest(`/src/${entry}`);
  await dev.waitForRequestsIdle();
  base.development = addressOf(dev);

  // Vitest sets `NODE_ENV` to `test`, and Vite builds for development under
  // anything but `production`.
  vi.stubEnv('NODE_ENV', 'production');
  await build(shared).finally(() => vi.unstubAllEnvs());
  built = await preview({ ...shared, preview: { port: 0, host: '127.0.0.1' } });
  base.production = addressOf(built);
}, 480_000);

afterAll(async () => {
  for (const collector of collectors) await collector.close();
  await dev?.close();
  await built?.close();
  if (root !== '') rmSync(root, { recursive: true, force: true });
});

async function collect(url: string, options: RouteCollectorOptions = {}): Promise<Collected> {
  const collector = await routeCollector({
    routes: { 'page/app': url },
    ready: { 'page/app': '[title]' },
    readyTimeoutMs: 15_000,
    ...options,
  })({
    config: {
      viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' },
      fonts: [],
    },
    plan: PLAN,
  });
  collectors.push(collector);
  return collector.collect(PLAN.subjects[0]!);
}

/** What the capture says about each titled element: its component chain, then its author. */
function attributed(collected: Collected): Record<string, { owners: string[]; createdBy?: string }> {
  if (!collected.ok) throw new Error(collected.because);
  if (collected.snapshot === undefined) throw new Error('collected no snapshot');
  const said: Record<string, { owners: string[]; createdBy?: string }> = {};
  for (const node of walk(collected.snapshot.root)) {
    const title = node.attributes['title'];
    if (title === undefined) continue;
    const { owners = [], createdBy } = node.provenance ?? {};
    said[title] = {
      owners: owners.map((owner) => owner.name),
      ...(createdBy !== undefined ? { createdBy } : {}),
    };
  }
  return said;
}

describe.skipIf(!BROWSER_AVAILABLE)('a Vue page captured by the route collector', () => {
  it.each(['development', 'production'] as const)('names what owns and what wrote each element, %s', async (mode) => {
    const said = attributed(await collect(base[mode], { roots: ['#opener'] }));

    expect(said['card']).toEqual({ owners: ['Card', 'App'], createdBy: 'Card' });
    expect(said['badge']).toEqual({ owners: ['Badge', 'Card', 'App'], createdBy: 'Badge' });
    // Passed into Card's slot: Card encloses it and App wrote it.
    expect(said['slotted']).toEqual({ owners: ['Card', 'App'], createdBy: 'App' });
    // Teleported to `body`, outside `#opener`.
    expect(said['modal']).toEqual({ owners: ['Modal', 'App'], createdBy: 'Modal' });
    expect(said['in modal']).toEqual({ owners: ['Modal', 'App'], createdBy: 'App' });
  }, 120_000);

  it('leaves teleported content out of the element beside the one that opened it', async () => {
    const said = attributed(await collect(base.production, { roots: ['#sibling'] }));

    expect(Object.keys(said)).toEqual(['options']);
    expect(said['options']!.owners).toEqual(['NamedByOption', 'App']);
  }, 120_000);

  it('names the file of each component it rendered, and both of two that share a name', async () => {
    const collected = await collect(base.development, { roots: ['#opener'] });
    if (!collected.ok) throw new Error(collected.because);
    const files = (name: string): string[] =>
      (collected.source?.[name] ?? []).map((ref) => relative(root, resolve(REPO, ref.file))).sort();

    expect(files('Card')).toEqual(['src/Card.vue']);
    expect(files('Badge')).toEqual(['src/Badge.vue', 'src/other/Badge.vue']);
  }, 120_000);

  it('claims no file for a production build', async () => {
    const collected = await collect(base.production, { roots: ['#opener'] });
    if (!collected.ok) throw new Error(collected.because);

    expect(collected.source?.['Card']).toBeUndefined();
  }, 120_000);

  it('names each framework’s own elements where two share a page', async () => {
    const said = attributed(await collect(`${base.development}both.html`, { ready: { 'page/app': '#page:has([title="island"]):has([title="options"])' } }));

    expect(said['options']!.owners).toEqual(['NamedByOption']);
    expect(said['island']!.owners).toEqual(['Island']);
  }, 120_000);
});

describe.skipIf(!BROWSER_AVAILABLE)('a Vue page that is still waiting on a <Suspense>', () => {
  const STILL = 'slow.html?ms=60000';
  const SOON = 'slow.html?ms=400';

  it.each(['development', 'production'] as const)('is refused, naming the component that waits, %s', async (mode) => {
    const collected = await collect(`${base[mode]}${STILL}`);

    expect(collected.ok).toBe(false);
    expect(collected.ok ? '' : collected.because).toMatch(/<Suspense>.*Page/);
  }, 120_000);

  it('is read once the component arrives', async () => {
    const said = attributed(await collect(`${base.production}${SOON}`));

    expect(Object.keys(said)).toEqual(['page', 'arrived']);
    expect(said['arrived']!.owners).toEqual(['Slow', 'Page']);
  }, 120_000);

  it('records the fallback of a subject declared a loading state', async () => {
    const said = attributed(await collect(`${base.production}${STILL}`, { loading: ['page/app'] }));

    expect(said['skeleton']!.createdBy).toBe('Page');
  }, 120_000);

  it('is refused when it is declared a loading state and has finished', async () => {
    const collected = await collect(`${base.production}${SOON}`, {
      loading: ['page/app'],
      ready: { 'page/app': '[title="arrived"]' },
    });

    expect(collected.ok).toBe(false);
    expect(collected.ok ? '' : collected.because).toContain('all 1 of its Suspense boundaries had resolved');
  }, 120_000);
});
