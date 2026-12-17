// compass: variance-authority.reach.crossings
import { listedDirectories, type DrawnMap } from '@variance-authority/report/map';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareCodeMap, updateSourceIndex } from '@variance-authority/sense';
import { testCoverageFile } from '@variance-authority/sense/test-selection';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { GRADES } from '../grades.js';
import { growFixture, INDEX } from './grow.fixture.js';
import { readGrades } from './view-grades-read.js';
import { viewMap } from './view-map-read.js';
import { mappedWorkspace } from './view-map.fixture.js';
import { unevenWorkspace } from './view-tests.fixture.js';

const { checkout, grow } = growFixture();

beforeEach(() => vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-grades-'))));
afterEach(() => vi.unstubAllEnvs());

describe('the functions at each grade under each directory the Map lists', () => {
  it('are what `variance grow --file` counts there, over every recorded suite', async () => {
    const root = await checkout({ suites: { unit: INDEX, e2e: { ...INDEX, modules: INDEX.modules.map((one) => ({ ...one, blocks: one.blocks.map((held) => (held.name === 'refund' ? { ...held, crossings: [{ test: 0, distance: 0 }] } : held)) })) } } });
    await prepareCodeMap(root, undefined, await updateSourceIndex(root));
    const map = viewMap(root);
    const read = await readGrades(root, [], map);
    if ('unread' in map || 'unread' in read) throw new Error(JSON.stringify(read));
    expect([read.grades, read.left]).toEqual([GRADES, []]);
    const counted = Object.keys(read.counts);
    expect(counted).toEqual(expect.arrayContaining(['packages/a', 'packages/a/src', 'packages/b', 'packages/b/src']));
    for (const directory of counted) {
      const { out } = await grow(root, '--file', directory === '' ? '.' : directory, '--format', 'json');
      expect([directory, read.counts[directory]]).toEqual([directory, (JSON.parse(out) as { grades: { counts: number[] } }).grades.counts]);
    }
  });

  it('are absent for a directory nothing is recorded under', async () => {
    const root = await unevenWorkspace();
    const map = viewMap(root) as DrawnMap;
    const read = await readGrades(root, [], map);
    if ('unread' in read) throw new Error(read.unread);
    expect([...listedDirectories(map).keys()].filter((one) => read.counts[one] === undefined)).toEqual(['packages/bare', 'packages/bare/src']);
  });

  it('name a suite whose record they leave out, and none that has no record', async () => {
    const root = await unevenWorkspace({ 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' }, e2e: { kind: 'e2e' }, unrun: { kind: 'unit' } } }) });
    const recorded = ['unit', 'e2e', 'unrun'].map((suite) => ({ suite, recording: testCoverageFile(root, { suite }) }));
    writeFileSync(recorded[1]!.recording, 'not a record');
    expect(await readGrades(root, recorded, viewMap(root))).toMatchObject({ left: [expect.stringMatching(/^e2e: /u)] });
  });

  it('are none where no suite recorded, and it says why', async () => {
    const root = await mappedWorkspace();
    expect(await readGrades(root, [], viewMap(root))).toEqual({ unread: expect.stringMatching(/./u) });
  });
});
