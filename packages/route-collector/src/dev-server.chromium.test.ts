import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { testSelectionProbes } from '@variance-authority/sense/journal';
import { selectTestFiles } from '@variance-authority/sense/test-selection';
import { afterEach, describe, expect, it } from 'vitest';
import { routeCollector, type Plan } from './index.js';

/**
 * An app with the probes in its Vite config, opened from the dev server.
 *
 * A dev server hands the browser each module by itself, so the page runs only
 * if the browser can load every import a module is served with, the
 * collector's included.
 */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn('\npackages/route-collector (dev server): skipped, no browser — npx playwright install chromium\n');
}

const SOURCE = [
  'export function greeting(name: string | undefined): string {',
  '  if (name === undefined) {',
  "    return 'nobody is here';",
  '  }',
  '  return `hello ${name}`;',
  '}',
  '',
].join('\n');
const NOBODY_LINE = 3;
const HELLO_LINE = 5;

const PLAN: Plan = { subjects: [{ subject: { id: 'page/home', kind: 'route' } }], notObserved: [], warnings: [] };

const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function app(): Promise<string> {
  // Real, because Vite names a module by the path it resolved to.
  const root = await realpath(await mkdtemp(resolve(tmpdir(), 'variance-dev-server-')));
  temporary.push(root);
  await mkdir(resolve(root, 'src'));
  await writeFile(resolve(root, 'index.html'), '<!doctype html><main id="app"></main><script type="module" src="/src/main.ts"></script>\n');
  await writeFile(resolve(root, 'src/greeting.ts'), SOURCE);
  await writeFile(
    resolve(root, 'src/main.ts'),
    "import { greeting } from './greeting.ts';\ndocument.querySelector('#app')!.innerHTML = `<p>${greeting('Ada')}</p>`;\n",
  );
  return root;
}

function diffAt(line: number): string {
  return `--- a/src/greeting.ts\n+++ b/src/greeting.ts\n@@ -${line},1 +${line},1 @@\n`;
}

const inChromium = BROWSER_AVAILABLE ? describe : describe.skip;

inChromium('a page of a Vite dev server whose config holds the probes', () => {
  it.each(['/', '/shop/'])('renders under the base `%s`, and the record holds what it ran', async (base) => {
    const root = await app();
    const server = await createServer({
      root,
      base,
      configFile: false,
      logLevel: 'silent',
      plugins: [testSelectionProbes({ root })],
      server: { host: '127.0.0.1', port: 0 },
    });
    const coverageFile = resolve(root, 'coverage.bin');
    try {
      await server.listen();
      const url = server.resolvedUrls!.local[0]!;

      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        await page.goto(url, { waitUntil: 'networkidle' });
        expect(await page.locator('#app').textContent()).toBe('hello Ada');
      } finally {
        await browser.close();
      }

      const collector = await routeCollector({
        routes: { 'page/home': url },
        roots: ['#app'],
        tests: { root, coverageFile },
      })({
        config: { viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' } },
        plan: PLAN,
      });
      try {
        expect(await collector.collect(PLAN.subjects[0]!)).toMatchObject({ ok: true });
      } finally {
        await collector.close();
      }
    } finally {
      await server.close();
    }

    expect(await selectTestFiles(coverageFile, diffAt(HELLO_LINE))).toEqual(['page/home']);
    expect(await selectTestFiles(coverageFile, diffAt(NOBODY_LINE))).toEqual([]);
  }, 120_000);
});
