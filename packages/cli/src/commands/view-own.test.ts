// compass: variance-authority.reach.crossings
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testCoverageFile } from '@variance-authority/sense/test-selection';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { packageRows } from './coverage-packages.js';
import { coverage } from './coverage.js';
import { viewMap } from './view-map-read.js';
import type { DrawnMap, MapPackage } from './view-map.js';
import { readOwn } from './view-own-read.js';
import { gapsOf, type OwnCounts } from './view-own.js';
import { mappedWorkspace } from './view-map.fixture.js';
import { unevenWorkspace } from './view-tests.fixture.js';

afterEach(() => vi.unstubAllEnvs());

const packageAt = (name: string, takes: readonly string[] = []): MapPackage => ({ package: name, directory: name, layer: 1, takes });
const mapOf = (packages: readonly MapPackage[]): DrawnMap => ({ current: true, roles: [], areas: [], packages });
const counts = (own: Readonly<Record<string, number>>): OwnCounts => ({ packages: Object.fromEntries(Object.entries(own).map(([name, held]) => [name, { regions: 100, any: 100, own: held }])), uncounted: {}, left: [] });

describe('what the own tests of each package entered', () => {
  const recorded = ['unit', 'e2e'];
  const located = (root: string) => recorded.map((suite) => ({ suite, recording: testCoverageFile(root, { suite }) }));

  it('is what `variance coverage --packages` counts, over every recorded suite, and nothing for a package none loaded', async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-own-')));
    const root = await unevenWorkspace();
    const own = await readOwn(root, located(root), viewMap(root));
    expect(own).toEqual({
      packages: {
        'packages/app': { regions: 2, any: 2, own: 2 },
        'packages/core': { regions: 4, any: 4, own: 2 },
        'packages/kit': { regions: 2, any: 2, own: 2 },
        'packages/lone': { regions: 2, any: 0, own: 0 },
      },
      uncounted: { 'tools/aside': 'the workspaces of package.json do not name it' },
      left: [],
    });
    const { entries, ownership } = await coverage({ command: 'coverage', root, packages: true }, undefined);
    const rows = packageRows(entries!, ownership!).filter(({ from }) => from !== 'packages/bare');
    expect((own as OwnCounts).packages).toEqual(Object.fromEntries(rows.map((row) => [row.from, { regions: row.regions, any: row.run, own: row.own }])));
  });

  it('names a suite whose record it cannot count', async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-own-')));
    const root = await unevenWorkspace();
    writeFileSync(testCoverageFile(root, { suite: 'e2e' }), 'not a record');
    expect(await readOwn(root, located(root), viewMap(root))).toMatchObject({ left: ['e2e: its record does not read'] });
  });

  it('says why where no suite recorded cases', async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-own-')));
    const root = await mappedWorkspace({ 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' }, e2e: { kind: 'e2e' } } }) });
    expect(await readOwn(root, located(root), viewMap(root))).toEqual({ unread: 'no suite recorded its cases' });
  });
});

describe('the imports that go from a package to one its own tests cover less', () => {
  it('are named widest gap first, and an import of a package covered as well or better is not', () => {
    const map = mapOf([packageAt('a', ['b', 'c', 'd']), packageAt('b', ['a']), packageAt('c', ['b']), packageAt('d')]);
    const gaps = gapsOf(map, counts({ a: 90, b: 70, c: 20, d: 90 }));
    expect(gaps.map(({ from, to, gap }) => [from.package, to.package, Math.round(gap * 100)])).toEqual([['a', 'c', 70], ['a', 'b', 20]]);
  });

  it('leave out a package nothing recorded, at either end', () => {
    const map = mapOf([packageAt('a', ['unrecorded']), packageAt('unrecorded', ['b']), packageAt('b')]);
    expect(gapsOf(map, counts({ a: 90, b: 10 }))).toEqual([]);
  });
});
