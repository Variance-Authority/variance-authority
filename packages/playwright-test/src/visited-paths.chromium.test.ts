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

// A real Playwright run over a page an instrumented build serves, recorded
// through `withTestSelection`, and each case read back as `variance story` reads it.
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../..');
const fixture = resolve(here, '../test/fixtures/visited-paths');

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/playwright-test visited paths: skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
}

describe.runIf(BROWSER_AVAILABLE)('the page paths a case visited', () => {
  let directory = '';

  beforeAll(async () => {
    directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-playwright-paths-'));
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

  const explained = (name: string) => {
    const [found] = recordedStatements(directory, name);
    if (found === undefined) throw new Error(`the run recorded no case named ${name}`);
    return found;
  };
  /** The functions of `src/shop.js` that ran. */
  const ran = (regions: readonly { readonly name: string }[]) => regions.map(({ name }) => name).filter((name) => ['home', 'list', 'leave', 'pay'].includes(name));
  /** Each path the case visited, in order, with what ran there. */
  const pathsOf = (name: string): unknown => explained(name).paths?.map(({ path, regions }) => [path, ran(regions)]);

  it('names the paths in order, with the code that ran while the page was on each, on both sides of a change inside one statement', () => {
    expect(pathsOf('moves inside one document')).toEqual([
      ['/', ['home']],
      ['/a', ['list', 'leave']],
      ['/b', ['pay']],
    ]);
  });

  it('names a path again when a later document comes back to it, a segment kept as observed', () => {
    expect(pathsOf('loads a document at each path, and comes back')).toEqual([
      ['/', ['home']],
      ['/orders/4711', ['leave']],
      ['/b', ['pay']],
      ['/', []],
    ]);
  });

  it('names a path once when a link leaves it for a page whose scripts are still loading', () => {
    expect(pathsOf('follows a link to a page whose scripts are still loading')).toEqual([
      ['/', ['home']],
      // The click pushes `/b` while on `/b`: one visit.
      ['/b', ['leave', 'pay']],
    ]);
  });

  it('names every path of a chain of pages that each send the browser on, and no code where it was not handed over', () => {
    expect(pathsOf('is sent through pages that send it on')).toEqual([
      ['/', []],
      ['/login', []],
      ['/authorize', []],
      ['/callback', ['home']],
    ]);
    expect(pathsOf('moves twice in a page with no collector')).toEqual([['/', []], ['/a', []], ['/b', []]]);
  });

  it('gives no path the code it cannot place, where the browser does not tell the page that its path changed', () => {
    const name = 'moves in a browser without the Navigation API';
    expect(pathsOf(name)).toEqual([['/', ['home']], ['/b', []]]);
    expect(ran(explained(name).pathless!.regions)).toEqual(['leave', 'pay']);
  });

  it('keeps the paths of a retried case\'s last attempt alone', () => {
    expect(pathsOf('retried > passes the second time')).toEqual([['/', ['home']]]);
    expect(pathsOf('retried > passes the second time with no page opened')).toEqual([]);
  });

  it('says a case whose page was at no path visited none', () => {
    expect(pathsOf('opens no page of an origin')).toEqual([]);
  });

  it('holds no origin, query or hash', async () => {
    const index = (await caseIndexOf(testCoverageFile(directory)))!.toString('latin1');

    for (const left of ['shop.test', 'token', 'in-the-query', 'in-the-first-query', 'in-the-hash']) expect(index).not.toContain(left);
  });
});
