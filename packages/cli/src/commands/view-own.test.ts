// compass: variance-authority.reach.crossings
import { type DrawnMap, gapsOf, type MapPackage, type OwnCounts } from '@variance-authority/report/map';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { caseSectionsAt } from '@variance-authority/sense/cases';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { packageRows } from './coverage-packages.js';
import { coverage } from './coverage.js';
import { viewMap } from './view-map-read.js';
import { readOwn } from './view-own-read.js';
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

  it('is that count where the test harness loads source no suite recorded', async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-own-')));
    const root = await unevenWorkspace({
      'vitest.config.mts': "import { setup } from './packages/core/src/setup.js';\nexport default setup();\n",
      'packages/core/src/setup.ts': 'export const setup = () => 1;\n',
    });
    const [unit] = located(root);
    const cases = caseSectionsAt(unit!.recording);
    const file = 'packages/core/src/index.test.ts';
    await writeTestCoverage(unit!.recording, {
      version: 3, instrumentation: 'fixture', modules: [],
      tests: [{ file, complete: true, preconditions: [{ name: file, digest: 'source:test' }, { name: 'vitest.config.mts', digest: 'source:config' }] }],
    }, cases);
    const own = await readOwn(root, located(root), viewMap(root)) as OwnCounts;
    const { entries, ownership } = await coverage({ command: 'coverage', root, packages: true }, undefined);
    const core = packageRows(entries!, ownership!).find(({ from }) => from === 'packages/core')!;
    expect(core.before).toBeGreaterThan(0);
    expect(own.packages['packages/core']).toEqual({ regions: core.regions, any: core.run, own: core.own });
  });

  it('names a suite whose record it cannot count', async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-own-')));
    const root = await unevenWorkspace();
    writeFileSync(testCoverageFile(root, { suite: 'e2e' }), 'not a record');
    expect(await readOwn(root, located(root), viewMap(root))).toMatchObject({ left: ['e2e: its record does not read'] });
  });

  it('says why where there is nothing to count by', async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-own-')));
    const root = await unevenWorkspace();
    const [recordings, map] = [located(root), viewMap(root)];
    expect(await readOwn(root, recordings, { unread: 'no code map' })).toEqual({ unread: 'no code map' });
    expect(await readOwn(root, recordings, { ...map as DrawnMap, packages: (map as DrawnMap).packages.slice(0, 1) })).toEqual({ unread: 'the repository is one package' });

    const manifest = join(root, 'package.json');
    const named = readFileSync(manifest, 'utf8');
    writeFileSync(manifest, named.replace('packages/*', 'elsewhere/*'));
    expect(await readOwn(root, recordings, map)).toEqual({ unread: 'the workspaces of package.json name no package the source index holds' });
    writeFileSync(manifest, named);

    const whole = readFileSync(recordings[0]!.recording);
    // Its header still reads and lists its cases; what follows does not.
    writeFileSync(recordings[0]!.recording, Buffer.from(whole).fill(0xff, Math.floor(whole.length / 2)));
    const why = expect.stringMatching(/^unit: its record could not be read, so record the suite again: ./u);
    expect(await readOwn(root, recordings.slice(0, 1), map)).toEqual({ unread: why });
    // The other suite is still counted.
    expect(await readOwn(root, recordings, map)).toMatchObject({ packages: expect.anything(), left: [why] });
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
    expect(gaps.map(({ from, to, gap }) => [from.package, to.package, gap])).toEqual([['a', 'c', 70], ['a', 'b', 20]]);
  });

  it('leave out two packages whose shares read the same', () => {
    const map = mapOf([packageAt('a', ['b']), packageAt('b')]);
    const near = { [map.packages[0]!.directory]: { regions: 10_000, any: 5001, own: 5001 }, [map.packages[1]!.directory]: { regions: 10_000, any: 5000, own: 5000 } };
    expect(gapsOf(map, { packages: near, uncounted: {}, left: [] })).toEqual([]);
  });

  it('leave out a package nothing recorded, at either end', () => {
    const map = mapOf([packageAt('a', ['unrecorded']), packageAt('unrecorded', ['b']), packageAt('b')]);
    expect(gapsOf(map, counts({ a: 90, b: 10 }))).toEqual([]);
  });
});
