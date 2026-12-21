// compass: variance-authority.reach.crossings
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testFileEntered } from '@variance-authority/sense/journeys';
import { rawRecord } from '@variance-authority/sense/raw-record';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { viewMap } from './view-map-read.js';
import { panesOf } from './view-panes.js';
import { openRecord } from './view-record.js';
import { readTests } from './view-tests-read.js';
import { leftOut, shapeOf, type ViewTests } from './view-tests.js';
import { suitesWorkspace, unpackagedWorkspace, write } from './view-tests.fixture.js';

/** The cases of every recorded suite, sorted into rows by how much code they entered or how long they took. */

const CACHE = mkdtempSync(join(tmpdir(), 'va-view-tests-cache-'));
let root: string;
let tests: ViewTests;

const recordings = (): { suite: string; recording: string }[] => ['unit', 'e2e'].map((suite) => ({ suite, recording: testCoverageFile(root, { suite }) }));

beforeAll(async () => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', CACHE);
  root = await suitesWorkspace();
  tests = readTests(recordings(), viewMap(root));
});
beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', CACHE);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const rows = (by: 'size' | 'time', within?: string): (readonly [string, string[]])[] =>
  shapeOf(tests, by, within).map(({ name, cases }) => [name, cases.map((row) => tests.name[row]!)] as const);

describe('the cases of every recorded suite', () => {
  it('sorts cases by how much code they entered, the widest first, a file entered twice counted once', () => {
    expect(rows('size')).toEqual([
      ['4 or more packages', ['four packages']],
      ['2–3 packages', ['two packages']],
      ['one package', ['one package']],
      ['one file', ['one file', 'carries no time']],
    ]);
  });

  it('sorts cases by how long they took, the longest first', () => {
    expect(rows('time')).toEqual([
      ['over 10 s', []],
      ['1–10 s', ['four packages']],
      ['0.1–1 s', ['two packages']],
      ['10–100 ms', ['one package']],
      ['under 10 ms', ['one file', 'enters nothing']],
    ]);
  });

  it('holds each suite’s cases and their time apart in a row', () => {
    const [widest, , , narrow] = shapeOf(tests, 'size');
    expect(tests.suites.map(({ name }) => name)).toEqual(['unit', 'e2e']);
    expect(widest).toMatchObject({ count: [0, 1], took: [0, 4000] });
    expect(narrow).toMatchObject({ count: [2, 0], took: [4, 0], timed: [1, 0] });
  });

  it('keeps the cases whose test file is in a package, the nearest one above it', () => {
    expect(rows('size', '@t/app').flatMap(([, cases]) => cases)).toEqual(['four packages']);
    expect(rows('size', '@t/kit').flatMap(([, cases]) => cases)).toEqual([]);
  });

  it('keeps test names and only links packages present in the scoped Map', () => {
    const map = viewMap(root);
    if ('unread' in map) throw new Error(map.unread);
    const record = openRecord(rawRecord(readFileSync(testCoverageFile(root, { suite: 'unit' }))));
    const pane = panesOf(record, 'unit', { tests, map: {
      ...map,
      packages: map.packages.filter((one) => one.package === '@t/core'),
      scope: { from: 'packages/core/', seeds: 1, startPackages: ['@t/core'], files: 1, unresolved: 0, unowned: 0 },
    } });
    const packageColumn = (bucket: string) => pane.detail('tier', `size/${bucket}`)!.tables[0]!.columns.find((column) => column.name === 'package')!;
    const out = packageColumn('4 or more packages');
    const inside = packageColumn('2–3 packages');
    expect([out.at(0), out.link?.(0)]).toEqual(['@t/app', undefined]);
    expect([inside.at(0), inside.link?.(0)]).toEqual(['@t/core', 'package/%40t%2Fcore']);
  });

  it('counts what a row cannot hold: no code entered, no time carried', () => {
    expect(leftOut(tests, 'size')).toEqual({ nothing: 1, unpackaged: 0, untimed: 1 });
    expect(leftOut(tests, 'time')).toEqual({ nothing: 0, unpackaged: 0, untimed: 1 });
  });

  it('counts no package for a file no package holds, as `variance covering` counts it', async () => {
    const at = await unpackagedWorkspace();
    const recording = testCoverageFile(at, { suite: 'unit' });
    const read = readTests([{ suite: 'unit', recording }], viewMap(at));
    const drawn = shapeOf(read, 'size').map(({ name, cases }) => [name, cases.map((row) => read.name[row])]);
    expect(drawn).toEqual([['4 or more packages', []], ['2–3 packages', ['two packages and a script']], ['one package', ['a package and a script']], ['one file', ['a script']]]);
    expect(leftOut(read, 'size')).toEqual({ nothing: 0, unpackaged: 1, untimed: 0 });
    const owner = testFileEntered(recording, at, 'packages/core/src/index.test.ts');
    expect([read.reached.filter((count) => count > 1).length, read.modules.filter((count) => count === 1).length]).toEqual([owner.crossing, owner.oneModule]);
  });

  it('has no sizes where there are no packages to count, and says why', () => {
    const bare = readTests(recordings(), { unread: 'no code map is kept' });
    expect(bare.unsized).toBe('no code map is kept');
    expect(shapeOf(bare, 'time').flatMap(({ cases }) => cases)).toHaveLength(5);
  });

  it('names a record it cannot open, and draws the others', () => {
    const broken = join(mkdtempSync(join(tmpdir(), 'va-view-broken-')), 'coverage.bin');
    writeFileSync(broken, 'not a record');
    const read = readTests([{ suite: 'bad', recording: broken }, ...recordings()], viewMap(root));
    expect(read.suites[0]).toMatchObject({ name: 'bad', cases: 0, unread: expect.any(String) });
    expect(read.name).toHaveLength(6);
  });

  it('names a damaged record, wherever the damage is, and adds none of its cases', () => {
    const [unit, e2e] = recordings();
    const whole = readFileSync(e2e!.recording);
    const damaged = join(mkdtempSync(join(tmpdir(), 'va-view-damaged-')), 'coverage.bin');
    const map = viewMap(root);
    for (let at = 0; at < whole.length; at += 1) {
      const bytes = Buffer.from(whole);
      bytes[at]! ^= 0xff;
      writeFileSync(damaged, bytes);
      const read = readTests([{ suite: 'e2e', recording: damaged }, unit!], map);
      expect(read.name.length, `byte ${at}`).toBe(read.suites[0]!.cases + 5);
    }
  });

  it('names a suite whose record holds no case', () => {
    write(root, 'unrun', 'packages/kit/src/index.test.ts', []);
    const read = readTests([{ suite: 'unrun', recording: testCoverageFile(root, { suite: 'unrun' }) }], viewMap(root));
    expect(read.suites).toEqual([{ name: 'unrun', cases: 0, unread: 'its record holds no case' }]);
  });
});
