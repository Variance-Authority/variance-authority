// compass: variance-authority.reach
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { storyDirectory } from '../story/directory.js';
import type { StoryEntry } from '../story/entries.js';
import type { CoveringRegion } from './covering-change.js';
import { areaOf, type GrowReading } from './grow-area.js';
import { commitRunsFile } from './commit-runs-read.js';
import { writeCommitRuns } from './commit-runs.js';
import { readGrowValues, storySnapshotDigest } from './grow-values-read.js';

const NAMES = ['one', 'two', 'three'];
const charges = { id: 'c', file: 'pay.test.ts', name: 'charges' };
const entry: StoryEntry = { path: 'charges.story', file: charges.file, name: charges.name, visits: 3 };

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'grow-values-read-'));
  writeFileSync(join(root, 'pay.ts'), NAMES.map((name) => `export function ${name}(fee) { return fee ? 1 : 2; }\n`).join(''));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** The values of `functions`, and how many times the record's cases and the story's steps were read to say them. */
async function asked(functions: readonly string[], said = (at: number) => [`handed fee: ${at + 1}`], lost: { readonly pages?: true; readonly partial?: true } = {}) {
  const reads = { record: 0, story: 0 };
  const regions = NAMES.map((name, at): CoveringRegion => ({
    kind: 'function', name, startLine: at + 1, endLine: at + 1, stopped: [], address: `${name}\0entry\0${1}`,
    get tests() {
      reads.record += 1;
      return [{ ...charges, distance: 0 }];
    },
  }));
  const readings: readonly GrowReading[] = [{ changes: [{ file: 'pay.ts', recorded: true, regions, cases: [] }] }];
  const now = areaOf(readings, { packages: new Map(), functions, limit: 3 });
  // What the addon reads off the story's route: every note said at each function, keyed by its place.
  const handed = () => {
    reads.story += 1;
    return {
      partial: lost.partial === true, ...(lost.pages ? { pages: true as const } : {}), unordered: new Set<string>(),
      handed: new Map(NAMES.map((name, at) => [`pay.ts\0${name}\0${at + 1}`, said(at)])),
    };
  };
  const values = await readGrowValues({ root, functions, limit: 3 }, { now, cuts: new Map([['pay.ts', undefined]]) }, {
    entries: () => [entry],
    handed,
  }) ?? [];
  return { values, reads };
}

describe('the values of many functions, read together', () => {
  it('says of each function what it says when that function is asked alone', async () => {
    const { values: together } = await asked(NAMES);
    const alone = await Promise.all(NAMES.map((name) => asked([name])));

    expect(together.map((one) => [one.name, one.stories])).toEqual([['one', 1], ['two', 1], ['three', 1]]);
    expect(together).toEqual(alone.flatMap(({ values }) => values));
  });

  it('reads the record as often for three functions as for one', async () => {
    expect((await asked(NAMES)).reads.record).toBe((await asked(['one'])).reads.record);
  });

  it('reads a story\'s steps once, however many functions it reached', async () => {
    expect((await asked(NAMES)).reads.story).toBe(1);
  });

  it('reads a component\'s moves in a case that ran in one page document, and none where two each number their instances', async () => {
    const said = () => ['handed #1.1 fee=1', 'handed #1.2 fee=0'];

    expect((await asked(['one'], said)).values[0]!.states?.moves).toMatchObject({ made: [{ from: ['truthy'], to: ['falsy'], cases: [{ file: charges.file, name: charges.name }] }], unread: 0 });
    expect((await asked(['one'], said, { pages: true })).values[0]!.states?.moves).toEqual({ unread: 2 });
  });

  it('says no move is unmade where the case\'s story dropped notes', async () => {
    const said = () => ['handed #1.1 fee=1', 'handed #1.2 fee=0'];

    expect((await asked(['one'], said)).values[0]!.states?.moves).toMatchObject({ unmade: 1, undecided: 0 });
    expect((await asked(['one'], said, { partial: true })).values[0]!.states?.moves).toMatchObject({ missing: [], unmade: 0, undecided: 1 });
  });
});

describe('the parts of a test no noted value needs', () => {
  it('names the listed members and the step whose removal changes no answer, each with an input that would', async () => {
    writeFileSync(join(root, 'pay.ts'), [
      'export function one(method = "GET") { return SENT.has(method.toUpperCase()); }',
      'const SENT = new Set(["PATCH", "POST"]);',
    ].join('\n'));

    const { values } = await asked(['one'], () => ["handed #1.1 method='POST'", "handed #1.2 method='GET'"]);

    expect(values[0]!.parts).toEqual([{
      kind: 'test', name: 'method', line: 1, spelled: 'SENT.has(method.toUpperCase())', unneeded: ["'PATCH'", '.toUpperCase()'], computed: ["'PATCH'", "'patch'"], computedAreParts: false, unreadable: 0,
    }]);
  });
});

describe('locality when the case or guard line cannot be placed', () => {
  const local = { ...charges, distance: 0 };
  const remote = { id: 'f', file: 'checkout.test.ts', name: 'checks out', distance: 0 };
  const callers = [local, remote];
  const fn: CoveringRegion = {
    kind: 'function', name: 'one', startLine: 1, endLine: 5, address: 'one\0entry\x001', tests: callers,
  };
  const guard: CoveringRegion = {
    kind: 'continuation', name: 'one', startLine: 3, endLine: 4, address: 'one\0if#0/after\x001', tests: callers,
  };
  const reading = (regions: readonly CoveringRegion[]): GrowReading => ({
    changes: [{ file: 'pay.ts', recorded: regions.length > 0, regions, cases: [] }],
  });
  const primary = reading([fn, guard]);

  it.each([
    { why: 'a suite could not be read', readings: [primary], refused: true },
    { why: 'a suite has no recording of this file', readings: [primary, reading([])] },
    { why: 'the guard line has no correspondence in the other suite', readings: [
      primary,
      { ...reading([{ ...fn, tests: [] }]), toFrame: new Map([['pay.ts', [{ oldStart: 3, oldCount: 1, newStart: 3, newCount: 1 }]]]) },
    ] },
    { why: 'the guard region lost an older case when its text changed', readings: [
      reading([fn, { ...guard, tests: [remote], overwritten: [local] }]),
    ] },
    { why: 'only code running during module load covered the guard line', readings: [
      reading([fn, { ...guard, tests: [], loaded: true }]),
    ], skips: true },
    { why: 'two cases in the same recorded test file share a title', readings: [
      reading([{ ...fn, tests: [...callers, { ...local, id: 'second' }] }, guard]),
    ] },
  ])('leaves locality unknown when $why', async ({ readings, refused, skips }) => {
    writeFileSync(join(root, 'pay.ts'), [
      'export function one(fee: number, skip: boolean) {',
      '  if (skip) return 3;',
      '  if (fee === 0) return 1;',
      '  return 2;',
      '}',
      ...(skips ? ['one(7, false);'] : []),
    ].join('\n'));
    const request = { root, functions: ['one'], limit: 3 };
    const now = areaOf(readings, { packages: new Map(), ...request });
    const storyRun = 'recorded-cycle';
    const records = await Promise.all(readings.map(async (_, at) => {
      const snapshot = join(root, `suite-${at}.bin`);
      writeFileSync(snapshot, 'recorded snapshot');
      const storySnapshot = storySnapshotDigest(snapshot)!;
      await writeCommitRuns(commitRunsFile(snapshot), {
        latest: '2026-01-01T00:00:00Z', runs: 1, storySnapshot,
        landings: [{ files: callers.map(({ file }) => file), storyRun }],
      });
      return { snapshot, storySnapshot };
    }));
    const tapes = storyDirectory(records[0]!.snapshot);
    const entries = callers.map((test) => ({ file: test.file, name: test.name, path: join(tapes, test.id), visits: 1, storyRun }));
    const values = await readGrowValues(request, { now, cuts: new Map([['pay.ts', undefined]]) }, {
      entries: () => entries,
      handed: (path) => {
        const test = entries.find((candidate) => candidate.path === path)!;
        return {
          partial: false, unordered: new Set<string>(),
          handed: new Map([[`pay.ts\0one\0${1}`, [`handed fee=${test.file === local.file ? 5 : 0}, skip=${skips === true}`]]]),
        };
      },
    }, {
      readings,
      records,
      refused: refused ? [{ suite: 'unread' }] : [],
      snapshotHops: async () => new Map([[local.file, 1], [remote.file, 2]]),
    });

    const zero = values?.[0]?.params.find(({ name }) => name === 'fee')?.handed.find(({ class: kind }) => kind === '0');
    expect(zero).toMatchObject({ cases: 1, nearest: { file: remote.file, hops: 2 }, reachUnknown: true });
    expect(zero).not.toHaveProperty('farther');
    expect(zero).not.toHaveProperty('noNearer');
  });
});

describe('locality at a guard line many cases entered', () => {
  // V8 refuses a call with more than about 125k arguments.
  it('reads the cases of a guard line 150k cases entered', async () => {
    const local = { ...charges, distance: 0 };
    const remote = { id: 'f', file: 'checkout.test.ts', name: 'checks out', distance: 0 };
    const others = Array.from({ length: 150_000 - 2 }, (_, at) => ({ id: `o${at}`, file: `other-${at}.test.ts`, name: 'runs', distance: 0 }));
    const fn: CoveringRegion = { kind: 'function', name: 'one', startLine: 1, endLine: 4, address: 'one\0entry\x001', tests: [local, remote] };
    const guard: CoveringRegion = { kind: 'continuation', name: 'one', startLine: 2, endLine: 3, address: 'one\0if#0/after\x001', tests: [local, remote, ...others] };
    const readings: readonly GrowReading[] = [{ changes: [{ file: 'pay.ts', recorded: true, regions: [fn, guard], cases: [] }] }];
    writeFileSync(join(root, 'pay.ts'), [
      'export function one(fee: number) {',
      '  if (fee === 0) return 1;',
      '  return 2;',
      '}',
    ].join('\n'));
    const request = { root, functions: ['one'], limit: 3 };
    const now = areaOf(readings, { packages: new Map(), ...request });
    const storyRun = 'recorded-cycle';
    const snapshot = join(root, 'suite-0.bin');
    writeFileSync(snapshot, 'recorded snapshot');
    const storySnapshot = storySnapshotDigest(snapshot)!;
    await writeCommitRuns(commitRunsFile(snapshot), {
      latest: '2026-01-01T00:00:00Z', runs: 1, storySnapshot,
      landings: [{ files: [local.file, remote.file], storyRun }],
    });
    const tapes = storyDirectory(snapshot);
    const entries = [local, remote].map((test) => ({ file: test.file, name: test.name, path: join(tapes, test.id), visits: 1, storyRun }));
    const values = await readGrowValues(request, { now, cuts: new Map([['pay.ts', undefined]]) }, {
      entries: () => entries,
      handed: (path) => {
        const test = entries.find((candidate) => candidate.path === path)!;
        return {
          partial: false, unordered: new Set<string>(),
          handed: new Map([[`pay.ts\0one\0${1}`, [`handed fee=${test.file === local.file ? 5 : 0}`]]]),
        };
      },
    }, {
      readings,
      records: [{ snapshot, storySnapshot }],
      refused: [],
      snapshotHops: async () => new Map([[local.file, 1], [remote.file, 2], ...others.map(({ file }) => [file, 3] as const)]),
    });

    // Only `remote` handed 0, and `local`, one hop nearer, reached the guard line without handing it.
    const zero = values?.[0]?.params.find(({ name }) => name === 'fee')?.handed.find(({ class: kind }) => kind === '0');
    expect(zero).toMatchObject({ cases: 1, nearest: { file: remote.file, hops: 2 }, farther: { file: local.file, hops: 1, line: 2 } });
    expect(zero).not.toHaveProperty('reachUnknown');
  });
});
