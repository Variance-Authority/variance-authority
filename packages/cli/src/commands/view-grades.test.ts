// compass: variance-authority.reach.crossings
import { listedDirectories, type DrawnMap } from '@variance-authority/report/map';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareCodeMap, updateSourceIndex } from '@variance-authority/sense';
import { testCoverageFile } from '@variance-authority/sense/test-selection';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { GRADES } from '../grades.js';
import { growFixture, INDEX } from './grow.fixture.js';
import { viewOutput } from './view-command.js';
import { readGrades } from './view-grades-read.js';
import { viewMap } from './view-map-read.js';
import { mappedWorkspace } from './view-map.fixture.js';
import { unevenWorkspace } from './view-tests.fixture.js';

const { checkout, grow } = growFixture();

const located = (root: string, ...suites: readonly string[]) => suites.map((suite) => ({ suite, recording: testCoverageFile(root, { suite }) }));

beforeEach(() => vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-grades-'))));
afterEach(() => vi.unstubAllEnvs());

describe('the functions at each grade under each directory the Map lists', () => {
  it('are what `variance grow --file` counts there, over every recorded suite', async () => {
    const root = await checkout({ suites: { unit: INDEX, e2e: { ...INDEX, modules: INDEX.modules.map((one) => ({ ...one, blocks: one.blocks.map((held) => (held.name === 'refund' ? { ...held, crossings: [{ test: 0, distance: 0 }] } : held)) })) } } });
    await prepareCodeMap(root, undefined, await updateSourceIndex(root));
    const map = viewMap(root);
    const read = await readGrades(root, located(root, 'unit', 'e2e'), map);
    if ('unread' in map || 'unread' in read) throw new Error(JSON.stringify(read));
    expect([read.grades, read.left]).toEqual([GRADES, []]);
    const counted = Object.keys(read.counts);
    expect(counted).toEqual(expect.arrayContaining(['packages/a', 'packages/a/src', 'packages/b', 'packages/b/src']));
    for (const directory of counted) {
      const { out } = await grow(root, '--file', directory === '' ? '.' : directory, '--format', 'json');
      expect([directory, read.counts[directory]]).toEqual([directory, (JSON.parse(out) as { grades: { counts: number[] } }).grades.counts]);
    }
  });

  it('are those `grow` counts where the suites\' records hold different functions and a farther suite is declared first', async () => {
    const root = await checkout({ suites: { e2e: { ...INDEX, modules: INDEX.modules.map((one) => ({ ...one, blocks: one.blocks.filter(({ name }) => name !== 'refund') })) }, unit: INDEX } });
    await prepareCodeMap(root, undefined, await updateSourceIndex(root));
    const page = readFileSync((await viewOutput({ command: 'view' }, root)).out.trim(), 'utf8');
    const { counts } = JSON.parse(/<script id="grades"[^>]*>(.*?)<\/script>/u.exec(page)![1]!) as { counts: Record<string, number[]> };
    const { out } = await grow(root, '--file', 'packages/a', '--format', 'json');
    expect(counts['packages/a']).toEqual((JSON.parse(out) as { grades: { counts: number[] } }).grades.counts);
  });

  it('are absent for a directory nothing is recorded under', async () => {
    const root = await unevenWorkspace();
    const map = viewMap(root) as DrawnMap;
    const read = await readGrades(root, located(root, 'unit', 'e2e'), map);
    if ('unread' in read) throw new Error(read.unread);
    expect([...listedDirectories(map).keys()].filter((one) => read.counts[one] === undefined)).toEqual(['packages/bare', 'packages/bare/src']);
  });

  it('name a suite whose record they leave out, and none that has no record', async () => {
    const root = await unevenWorkspace({ 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' }, e2e: { kind: 'e2e' }, unrun: { kind: 'unit' } } }) });
    writeFileSync(testCoverageFile(root, { suite: 'e2e' }), 'not a record');
    expect(await readGrades(root, located(root, 'unit', 'e2e', 'unrun'), viewMap(root))).toMatchObject({ left: ['e2e: its record does not read'] });
  });

  it('are none where no suite recorded, and it says why', async () => {
    const root = await mappedWorkspace();
    expect(await readGrades(root, [{ recording: testCoverageFile(root) }], viewMap(root))).toEqual({ unread: 'no suite recorded its cases' });
  });
});
