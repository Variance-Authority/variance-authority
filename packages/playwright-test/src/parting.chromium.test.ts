import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { compareOutcomes } from '@variance-authority/sense/story';
import { afterAll, describe, expect, it } from 'vitest';
// The record's sections are read by sense's own readers, which it publishes
// only through the checkout's records, so this reads them the way they do.
import { caseSectionsOf } from '../../sense/src/test-selection/case-record.js';
import { readingsOf } from '../../sense/src/test-selection/case-readings.js';

// One real Playwright run with `retries: 1`, over cases whose first attempt
// throws and whose retry passes.
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../..');
const fixture = resolve(here, '../test/fixtures/parting');
const spec = 'packages/playwright-test/test/fixtures/parting/tests/page.spec.ts';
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
    '\npackages/playwright-test parting: skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
}

afterAll(async () => {
  await Promise.all(directories.map((directory) => rm(directory, { recursive: true, force: true })));
});

describe.runIf(BROWSER_AVAILABLE)('a Playwright case a retry turned green', () => {
  it('reads its attempts apart from one run: what only the passing one reached, and nothing where both ran the same code', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-playwright-parting-'));
    directories.push(directory);
    const coverageFile = resolve(directory, 'coverage.bin');
    await promisify(execFile)(
      process.execPath,
      [resolve(repository, 'node_modules/@playwright/test/cli.js'), 'test', '--config', resolve(fixture, 'playwright.config.mjs')],
      { cwd: fixture, env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: coverageFile, VARIANCE_AUTHORITY_CACHE: resolve(directory, 'cache') } },
    );

    const { index, readings } = caseSectionsOf(await readFile(coverageFile));
    const compared = (name: string) => {
      const read = readingsOf(readings, index, `${spec} > ${name}`);
      return read === undefined ? undefined : compareOutcomes({ file: spec, name, readings: read });
    };

    const clicks = compared('clicks')!;
    expect(clicks).toMatchObject({ passed: 1, threw: 1 });
    expect(clicks.onlyPassed.map(({ name }) => name)).toEqual(['handle']);
    expect(clicks.onlyThrew).toEqual([]);

    expect(compared('fails once over the same code')).toMatchObject({ passed: 1, threw: 1, onlyPassed: [], onlyThrew: [], moved: [] });
    expect(compared('runs once')).toBeUndefined();
  }, 240_000);
});
