// compass: variance-authority.reach.crossings
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testCoverageFile } from '@variance-authority/sense/test-selection';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { viewMap } from './view-map-read.js';
import { readTests } from './view-tests-read.js';
import { leftOut, shapeOf, type ViewTests } from './view-tests.js';
import { suitesWorkspace } from './view-tests.fixture.js';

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
    expect(narrow).toMatchObject({ count: [2, 0], took: [4, 0] });
  });

  it('keeps the cases whose test file is in a package, the nearest one above it', () => {
    expect(rows('size', '@t/app').flatMap(([, cases]) => cases)).toEqual(['four packages']);
    expect(rows('size', '@t/kit').flatMap(([, cases]) => cases)).toEqual([]);
  });

  it('counts what a row cannot hold: no code entered, no time carried', () => {
    expect(leftOut(tests, 'size')).toEqual({ nothing: 1, untimed: 1 });
    expect(leftOut(tests, 'time')).toEqual({ nothing: 0, untimed: 1 });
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
});
