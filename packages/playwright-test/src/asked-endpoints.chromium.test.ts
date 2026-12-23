// compass: variance-authority.reach.crossings
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { recordedStatements } from '@variance-authority/sense/story';
import { caseIndexOf } from '@variance-authority/sense/cases';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// A real Playwright run over a page and endpoints a real server serves, recorded
// through `withTestSelection`, and each case read back as `variance story` reads it.
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../..');
const fixture = resolve(here, '../test/fixtures/asked-endpoints');

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/playwright-test asked endpoints: skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
}

describe.runIf(BROWSER_AVAILABLE)('the endpoints a case asked', () => {
  let directory = '';

  beforeAll(async () => {
    directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-playwright-endpoints-'));
    await promisify(execFile)(
      process.execPath,
      [resolve(repository, 'node_modules/@playwright/test/cli.js'), 'test', '--config', resolve(fixture, 'playwright.config.mjs')],
      {
        cwd: fixture,
        env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: testCoverageFile(directory), VARIANCE_AUTHORITY_CACHE: resolve(directory, 'cache') },
      },
    );
  }, 120_000);

  afterAll(() => rm(directory, { recursive: true, force: true }));

  /** Each endpoint the case asked, in order, with who answered. */
  const endpointsOf = (name: string): unknown => {
    const [found] = recordedStatements(directory, name);
    if (found === undefined) throw new Error(`the run recorded no case named ${name}`);
    return found.endpoints?.map(({ method, path, answer }) => [`${method} ${path}`, answer]);
  };

  it('lists the mocked endpoint and the served one, each with who answered, in the order first asked and each once', () => {
    expect(endpointsOf('asks a mocked endpoint and a served one')).toEqual([
      ['GET /api/cart', 'mocked'],
      ['GET /api/price', 'server'],
      ['POST /api/price', 'server'],
    ]);
    expect(endpointsOf('asks by XHR')).toEqual([['GET /api/price', 'server']]);
  });

  it('says that a repeat the browser held was cached, beside the answer it held', () => {
    expect(endpointsOf('asks again for what the browser holds')).toEqual([
      ['GET /api/currencies', 'server'],
      ['GET /api/currencies', 'cached'],
    ]);
  });

  it('lists both an endpoint that sends the page on and the one it is sent to', () => {
    expect(endpointsOf('asks an endpoint that sends it on')).toEqual([['GET /api/moved', 'server'], ['GET /api/price', 'server']]);
  });

  it('lists an endpoint with no answer where none came, or a service worker gave it', () => {
    expect(endpointsOf('asks an endpoint that never answers')).toEqual([['GET /api/cart', undefined]]);
    expect(endpointsOf('asks an endpoint a service worker answers')).toEqual([['GET /api/offline', undefined]]);
  });

  it('says the server answered what a page posted before it left', () => {
    expect(endpointsOf('logs in and leaves')).toEqual([['POST /api/login', 'server']]);
  });

  it('holds an empty list for a case that asked nothing of its own origin', () => {
    expect(endpointsOf('asks another origin')).toEqual([]);
  });

  it('keeps the endpoints of a retried case\'s last attempt alone', () => {
    expect(endpointsOf('retried > passes the second time')).toEqual([['GET /api/last-attempt', 'server']]);
    expect(endpointsOf('retried > asks nothing the second time')).toEqual([]);
  });

  it('holds no origin, query or hash', async () => {
    const index = (await caseIndexOf(testCoverageFile(directory)))!.toString('latin1');

    for (const left of ['127.0.0.1', 'token', 'in-the-query', 'in-the-hash', 'api/track']) expect(index).not.toContain(left);
  });
});
