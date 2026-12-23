// compass: variance-authority.reach.crossings
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { countCoverage } from '@variance-authority/sense/coverage-count';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { coverage } from './coverage.js';
import { readExecutionIndex } from './execution-input.js';
import { viewOutput } from './view-command.js';
import { suitesWorkspace, unevenWorkspace } from './view-tests.fixture.js';

/** What the page `variance view` writes carries of every recorded suite, and what it carries of one. */

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-every-')));
});

afterEach(() => vi.unstubAllEnvs());

const written = async (root: string, suite?: string): Promise<string> =>
  readFileSync((await viewOutput({ command: 'view', ...(suite === undefined ? {} : { suite }) }, root)).out.trim(), 'utf8');

/** The JSON the page carries under `id`, or `undefined` where it carries none. */
function carried(page: string, id: string): any {
  const base64 = new RegExp(`<script id="${id}" type="application/octet-stream">([^<]*)</script>`, 'u').exec(page)?.[1];
  return base64 === undefined ? undefined : JSON.parse(gunzipSync(Buffer.from(base64, 'base64')).toString('utf8'));
}

describe('variance view over every recorded suite', () => {
  it('counts a region as run when any suite ran it, as `variance coverage` counts it', async () => {
    const root = await unevenWorkspace();
    const every = carried(await written(root), 'every');
    const indexes = await Promise.all(['unit', 'e2e'].map((suite) => readExecutionIndex(testCoverageFile(root, { suite }))));
    const count = countCoverage(indexes.map((index) => ({ index })));
    expect(every).toMatchObject({ regions: count.regions, run: count.run, unjoined: count.unjoined });
    const run = Object.fromEntries(every.modules.map((module: any) => [module.path, [module.run, module.by]]));
    // Only `unit` enters `kit`, and only `e2e` enters `app`.
    expect(run['packages/kit/src/index.ts']).toEqual([2, ['unit']]);
    expect(run['packages/app/src/index.ts']).toEqual([2, ['e2e']]);
    expect(every.modules.reduce((sum: number, module: any) => sum + module.run, 0)).toBe(count.run);
  });

  it('leaves out what no declared entry point reaches, as `variance coverage` does', async () => {
    const root = await unevenWorkspace({
      'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' }, e2e: { kind: 'e2e' } }, entrypoints: { 'packages/kit': ['src/index.ts'] } }),
    });
    const { count } = await coverage({ command: 'coverage', root, format: 'json' }, undefined);
    const every = carried(await written(root), 'every');
    expect(every).toMatchObject({ regions: count.regions, run: count.run, unjoined: count.unjoined });
    expect(every.modules).toHaveLength(count.files);
    expect(every.modules.map(({ path }: any) => path)).not.toContain('tools/aside/src/index.ts');
  });

  it('gives each suite its kind and its own figure, and names a declared suite with no record', async () => {
    const every = carried(await written(await suitesWorkspace()), 'every');
    expect(every.suites.map(({ name, kind }: any) => [name, kind])).toEqual([['unit', 'unit'], ['e2e', 'e2e']]);
    for (const suite of every.suites) expect(suite.run).toBeLessThan(every.run);
    expect(every.left).toEqual(['unrun: nothing is recorded']);
  });

  it('names a suite whose record does not read, and counts the rest', async () => {
    const root = await suitesWorkspace();
    const at = testCoverageFile(root, { suite: 'unrun' });
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, 'not a record');
    const every = carried(await written(root), 'every');
    expect(every.suites.map(({ name }: any) => name)).toEqual(['unit', 'e2e']);
    expect(every.left).toEqual(['unrun: its record does not read']);
  });

  it('carries one whole record, and no combined figures, where a suite is named', async () => {
    const page = await written(await suitesWorkspace(), 'unit');
    expect(page).toContain('<script id="recording"');
    expect(carried(page, 'every')).toBeUndefined();
  });

  it('carries no whole record where it carries every suite', async () => {
    expect(await written(await suitesWorkspace())).not.toContain('<script id="recording"');
  });
});
