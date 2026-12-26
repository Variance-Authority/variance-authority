import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { requireEngines } from '@variance-authority/playwright/engines';
import { afterAll, describe, expect, it } from 'vitest';

// Specs run through the fixtures as a suite runs them: one sets `timezoneId` and
// `locale` with `test.use`, one sets neither under a project that sets neither,
// and one runs under a project that sets both. The last runs in each engine.
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../..');
const fixture = resolve(here, '../test/fixtures/page-region');
const directories: string[] = [];

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/playwright-test page region: skipped.\n  no browser — npx playwright install chromium\n',
  );
}

afterAll(async () => {
  await Promise.all(directories.map((directory) => rm(directory, { recursive: true, force: true })));
});

// A host timezone that is not UTC on every machine, a CI runner in UTC
// included, so a page left in the host's timezone reads differently from one
// pinned to UTC.
const HOST = { TZ: 'Pacific/Kiritimati' };

async function runSpec(
  spec: string,
  env: NodeJS.ProcessEnv = {},
  ...args: readonly string[]
): Promise<{ stdout: string; baselines: string }> {
  const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-playwright-region-'));
  directories.push(directory);
  const baselines = resolve(directory, 'baselines');
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [resolve(repository, 'node_modules/@playwright/test/cli.js'), 'test', '--config', resolve(fixture, 'playwright.config.mjs'), spec, ...args],
    { cwd: fixture, env: { ...process.env, ...env, VARIANCE_AUTHORITY_BASELINES: baselines } },
  );
  return { stdout, baselines };
}

describe.runIf(BROWSER_AVAILABLE)('the region a test is handed', () => {
  it('paints in the timezone and locale its page runs in, not the project default', async () => {
    await expect(runSpec('tests/region.spec.ts')).resolves.toMatchObject({ stdout: expect.stringContaining('1 passed') });
  }, 120_000);

  it('opens the page in UTC and en-US, not the host timezone, when nothing declares either', async () => {
    await expect(runSpec('tests/undeclared.spec.ts', HOST)).resolves.toMatchObject({
      stdout: expect.stringContaining('1 passed'),
    });
  }, 120_000);

  it('opens the page in the timezone and locale the project declares', async () => {
    await expect(runSpec('tests/declared.spec.ts', HOST)).resolves.toMatchObject({
      stdout: expect.stringContaining('1 passed'),
    });
  }, 120_000);
});

describe.runIf(BROWSER_AVAILABLE)('the engine a test is handed', () => {
  it.each(requireEngines())('paints a page opened in %s in that engine, and files the baseline under it', async (engine) => {
    const { baselines } = await runSpec('tests/engine.spec.ts', {}, `--project=${engine}`, '--update-snapshots=all');
    const records = (await readdir(baselines)).filter((name) => name.endsWith('.json')).sort();
    expect(records).toEqual([`fixture-${engine}.json`, `observe-${engine}.json`]);
    for (const record of records) {
      const { identity } = JSON.parse(await readFile(resolve(baselines, record), 'utf8')) as {
        identity: { renderer: string; engine: string };
      };
      expect(identity.renderer).toBe(`playwright-${engine}`);
      expect(identity.engine).toMatch(new RegExp(`^${engine}@`));
    }
  }, 120_000);
});
