import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { caseIndexOf } from '@variance-authority/sense/cases';
import { decodeExecutionIndex, type ExecutionIndex } from '@variance-authority/sense/execution';
import { openSetColumns } from '@variance-authority/sense/record';
import { rowOf } from '@variance-authority/sense/case-said';
import type { BrowserType } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// A case's lines are read by sense's selection, which publishes no reader of
// them, so this reads them the way it does.
import { lineAt, linesOf } from '../../../packages/sense/dist/test-selection/case-lines.js';
import { attemptJourney } from '../../../packages/playwright-test/dist/attempt-journey.js';
import { unbuilt } from '../../unbuilt.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../..');
const fixture = resolve(here, '../fixture');
const at = (path: string): string => `cases/playwright-oldest-case/fixture/${path}`;
// The Playwright this case installs, not the repository's own: the run under test is the oldest's.
const installed = resolve(here, '../node_modules/@playwright/test');
const cli = resolve(installed, 'cli.js');
const version = (JSON.parse(readFileSync(resolve(installed, 'package.json'), 'utf8')) as { version: string }).version;

// The browser the repository's Playwright installed, because no machine that
// runs this suite holds the build the oldest one would ask for.
const browser = ((): string | undefined => {
  const { chromium } = createRequire(import.meta.url)(resolve(repository, 'node_modules/@playwright/test')) as {
    chromium: { executablePath(): string };
  };
  try {
    return existsSync(chromium.executablePath()) ? chromium.executablePath() : undefined;
  } catch {
    return undefined;
  }
})();

if (browser === undefined) {
  unbuilt(
    '\ncases/playwright-oldest-case, the record test: skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
}

let directory: string;
const coverage = (): string => resolve(directory, 'coverage.bin');
const playwright = (...flags: string[]) =>
  promisify(execFile)(process.execPath, [cli, 'test', '--config', resolve(fixture, 'playwright.config.mjs'), ...flags], {
    cwd: fixture,
    env: {
      ...process.env,
      // A workspace link's real path resolves the repository's
      // `@playwright/test`, and two in one process refuse to load. An install
      // has one, and this keeps the link where an install would put the package.
      NODE_OPTIONS: '--preserve-symlinks',
      VARIANCE_AUTHORITY_COVERAGE: coverage(),
      VARIANCE_AUTHORITY_CACHE: resolve(directory, 'cache'),
      FIXTURE_CHROMIUM: browser,
    },
  });

beforeAll(async () => {
  directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-playwright-oldest-'));
});
afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe('the oldest Playwright this project takes', () => {
  it('is the one this case installs', () => {
    const manifest = (name: string) =>
      JSON.parse(readFileSync(resolve(repository, `packages/${name}/package.json`), 'utf8')) as {
        dependencies: Record<string, string>;
        peerDependencies: Record<string, string>;
      };
    const peer = `>=${version.split('.').slice(0, 2).join('.')} <2`;

    expect({
      'playwright-test': manifest('playwright-test').peerDependencies['@playwright/test'],
      presentation: manifest('presentation').peerDependencies['@playwright/test'],
      playwright: manifest('playwright').dependencies['playwright'],
    }).toEqual({ 'playwright-test': peer, presentation: peer, playwright: `^${version}` });
  });

  it('refuses a shard, which it would split test by test', async () => {
    await expect(playwright('--shard', '1/2')).rejects.toMatchObject({
      stderr: expect.stringContaining('refusing shard 1/2'),
    });
  });

  // Its `clearCookies({ name })` empties the jar and puts back what did not
  // match, so two at once restore each other's cookie.
  it.runIf(browser !== undefined)('takes a finished attempt\'s journey off a context, and nothing else', async () => {
    // The library alone: the test package refuses to load beside the repository's.
    const { chromium } = createRequire(import.meta.url)(resolve(here, '../node_modules/playwright-core')) as { chromium: BrowserType };
    const launched = await chromium.launch({ executablePath: browser });
    try {
      // A context of this release's own client: no leased one is 1.55's.
      const context = await launched.newContext();
      const url = 'http://shop.test';
      await context.addCookies([{ name: 'session', value: 'signed-in', url }]);
      const attempt = attemptJourney(async () => ({
        journey: 'j1',
        cookies: [{ name: 'journey', value: 'j1', url }, { name: 'return', value: 'home', url }],
      }), () => {});
      const names = async () => (await context.cookies()).map(({ name }) => name).sort();

      await attempt.carry(context);

      // What a test reads out is the suite's, traced or not, and two at once.
      const saved = async () => (await context.storageState()).cookies.map(({ name }) => name);
      await context.tracing.start({ snapshots: true });
      expect(await Promise.all([saved(), names(), saved()])).toEqual([['session'], ['session'], ['session']]);
      expect((await context.request.storageState()).cookies.map(({ name }) => name)).toEqual(['session']);

      // A test that clears its cookies is still the same attempt.
      let sent = '';
      await context.route(`${url}/**`, async (route) => {
        sent = (await route.request().allHeaders())['cookie'] ?? '';
        await route.fulfill({ body: '' });
      });
      const page = await context.newPage();
      await context.clearCookies({ name: 'basket' });
      await page.goto(url);
      expect(sent.split('; ').sort()).toEqual(['journey=j1', 'return=home', 'session=signed-in']);

      // One it did not wait for puts back what it read, which is the suite's.
      const clearing = context.clearCookies({ name: 'basket' });
      await attempt.end();
      await clearing;
      expect(await names()).toEqual(['session']);
    } finally {
      await launched.close();
    }
  }, 60_000);

  describe.runIf(browser !== undefined)('run over a spec', () => {
    let index: ExecutionIndex;
    let cases: Awaited<ReturnType<typeof caseIndexOf>>;
    let test: number;
    let spec: string[];
    const named = (statement: string) => spec.findIndex((text) => text.endsWith(`// ${statement}`)) + 1;

    beforeAll(async () => {
      await playwright();
      cases = await caseIndexOf(coverage());
      index = decodeExecutionIndex(cases!);
      test = index.tests.findIndex((entry) => entry.id === `${at('tests/shop.spec.ts')} > at the till > pays for what it chose`);
      spec = (await readFile(resolve(fixture, 'tests/shop.spec.ts'), 'utf8')).split('\n');
    }, 120_000);

    it('records the spec line that first reached each region of the page', async () => {
      const lines = linesOf(openSetColumns(cases!)!.testLines, test);
      const module = index.modules.findIndex((entry) => entry.file === at('src/shop.js'));
      const source = (await readFile(resolve(fixture, 'src/shop.js'), 'utf8')).split('\n');
      const reached = (name: string) => {
        const line = source.findIndex((text) => text.startsWith(`function ${name}(`)) + 1;
        const blocks = index.modules[module]!.blocks;
        const block = blocks.findLastIndex((entry) => entry.startLine <= line && line <= entry.endLine);
        return lines === undefined ? undefined : lineAt(lines, module, block);
      };

      expect({ choose: reached('choose'), pay: reached('pay') }).toEqual({
        choose: { line: named('chooses'), ambient: false },
        pay: { line: named('pays'), ambient: false },
      });
    });

    // The level is the one thing here only this release's own test loader
    // can say: which `describe` declared the `beforeEach` that was running.
    it('places what a beforeEach arranged at the describe that declared it', () => {
      expect(rowOf(index.tests[test]!)).toEqual([
        { name: 'fixture:network', value: 'mocked', site: `${at('tests/shop.spec.ts')}:${named('arranges')}`, level: 1 },
      ]);
    });
  });
});
