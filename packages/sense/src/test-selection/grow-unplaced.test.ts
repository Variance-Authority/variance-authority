// compass: variance-authority.reach
import { describe, expect, it } from 'vitest';
import { growArea, type GrowReading } from './grow-area.js';
import type { CoveringRegion } from './covering-change.js';
import type { Hunk } from './placed.js';
import type { ExecutionTest } from './reverse.js';

/**
 * An older suite's record of a callback, read in a text where the edit left
 * two callbacks of its name: which one its case ran is not known, so neither
 * is said to be run by it, nor to be run by nothing.
 */

const FILE = 'a/panel.ts';
const opens: ExecutionTest = { id: 'e', file: 'a/panel.e2e.ts', name: 'opens the panel' };
const draws: ExecutionTest = { id: 'u', file: 'a/panel.test.ts', name: 'draws' };
const packages = new Map([FILE, opens.file, draws.file].map((file) => [file, { home: 'a', name: 'a' }]));

const callback = (startLine: number, endLine: number, tests: readonly ExecutionTest[], occurrence = 1): CoveringRegion => ({
  kind: 'function', name: 'panel/when.arg0', startLine, endLine, tests: tests.map((test) => ({ ...test, distance: 0 })), stopped: [],
  address: `panel/when.arg0\0entry\0${occurrence}`,
});
const reading = (suite: string, regions: readonly CoveringRegion[], more: Partial<GrowReading> = {}): GrowReading =>
  ({ suite, changes: [{ file: FILE, recorded: true, regions, cases: [] }], ...more });
const older = (regions: readonly CoveringRegion[], hunk: Hunk) => reading('e2e', regions, { cut: 'old', toFrame: new Map([[FILE, [hunk]]]) });

const SEVERAL: Hunk = { oldStart: 6, oldCount: 1, newStart: 6, newCount: 4 };
const ONE: Hunk = { oldStart: 5, oldCount: 1, newStart: 5, newCount: 2 };

describe('an older record of a region the edit left two of', () => {
  it.each([
    ['several lines', [5, 8], [[5, 7], [8, 11]], SEVERAL],
    ['one line', [5, 5], [[5, 5], [6, 6]], ONE],
  ] as const)('credits its case to neither callback of %s, and names it unplaced', (_lines, was, is, hunk) => {
    const area = growArea([
      reading('unit', [callback(is[0][0], is[0][1], []), callback(is[1][0], is[1][1], [], 2)]),
      older([callback(was[0], was[1], [opens])], hunk),
    ], { packages, limit: 3 });

    expect(area.toRead).toEqual([]);
    expect(area.unguarded.map(({ startLine, endLine, kind, unread, unsettled }) => ({ startLine, endLine, kind, unread, unsettled }))).toEqual(
      is.map(([startLine, endLine]) => ({ startLine, endLine, kind: 'unknown', unread: undefined, unsettled: { suites: ['e2e'], kind: 'unwalked' } })),
    );
    expect(area.unsettled).toEqual([{ suite: 'e2e', file: FILE, region: 'function', name: 'panel/when.arg0', startLine: was[0], endLine: was[1] }]);
  });

  it('leaves the callback a fresh case runs to read, and says only the other unknown', () => {
    const area = growArea([
      reading('unit', [callback(5, 7, []), callback(8, 11, [draws], 2)]),
      older([callback(5, 8, [opens])], SEVERAL),
    ], { packages, limit: 3 });

    expect(area.toRead.map((region) => [region.startLine, region.own])).toEqual([[8, 1]]);
    expect(area.unguarded.map((region) => [region.startLine, region.kind])).toEqual([[5, 'unknown']]);
  });

  it('says both callbacks unwalked when no case ran the older one, since nothing it says is lost', () => {
    const area = growArea([
      reading('unit', [callback(5, 7, []), callback(8, 11, [], 2)]),
      older([callback(5, 8, [])], SEVERAL),
    ], { packages, limit: 3 });

    expect(area.unguarded.map((region) => [region.startLine, region.kind])).toEqual([[5, 'unwalked'], [8, 'unwalked']]);
    expect(area.unsettled).toEqual([]);
  });

  it('credits its case to the only callback of its name, edited', () => {
    const area = growArea([
      reading('unit', [callback(5, 11, [])]),
      older([callback(5, 8, [opens])], SEVERAL),
    ], { packages, limit: 3 });

    expect(area.toRead.map((region) => [region.startLine, region.endLine, region.own])).toEqual([[5, 11, 1]]);
    expect(area.unsettled).toEqual([]);
  });

  it('keeps a branch its case may run apart from the new branch around it, which it cannot', () => {
    const branch = (path: string, startLine: number, endLine: number, tests: readonly ExecutionTest[]): CoveringRegion =>
      ({ ...callback(startLine, endLine, tests), kind: 'branch', name: 'panel', address: ['panel', path, 1].join('\0') });
    // One line became an `else` holding two `then`s: the `else` is written, and either `then` may be the older one.
    const area = growArea([
      reading('unit', [branch('if#0/else', 5, 12, []), branch('if#0/else/if#0/then', 6, 8, []), branch('if#0/else/if#1/then', 9, 11, [])]),
      older([branch('if#0/then', 5, 5, [opens])], { oldStart: 5, oldCount: 1, newStart: 5, newCount: 8 }),
    ], { packages, limit: 3 });

    expect(area.unguarded.map((region) => [region.startLine, region.kind]).sort()).toEqual([[5, 'unwalked'], [6, 'unknown'], [9, 'unknown']].sort());
  });

  it('names them by file, then by line, then by suite, whatever order the records are read in', () => {
    const OTHER = 'a/aside.ts';
    const named = (name: string, region: CoveringRegion): CoveringRegion => ({ ...region, name, address: region.address!.replace('panel/when.arg0', name) });
    // `late` stands 20 lines below `early`, and one edit each leaves two of both.
    const now = [named('late', callback(25, 27, [])), named('late', callback(28, 31, [], 2)), named('early', callback(5, 7, [])), named('early', callback(8, 11, [], 2))];
    const was = [named('late', callback(22, 25, [opens])), named('early', callback(5, 8, [opens]))];
    const hunks: readonly Hunk[] = [SEVERAL, { oldStart: 23, oldCount: 1, newStart: 26, newCount: 4 }];
    const changes = (regions: readonly CoveringRegion[]) => [FILE, OTHER].map((file) => ({ file, recorded: true, regions, cases: [] }));
    const stale = (suite: string): GrowReading => ({ suite, changes: changes(was), cut: 'old', toFrame: new Map([FILE, OTHER].map((file) => [file, hunks])) });

    const area = growArea([{ suite: 'unit', changes: changes(now) }, stale('integration'), stale('e2e')], {
      packages: new Map([...packages, [OTHER, { home: 'a', name: 'a' }]]), limit: 3,
    });

    expect(area.unsettled.map(({ file, name, suite }) => [file, name, suite])).toEqual([OTHER, FILE].flatMap((file) =>
      ['early', 'late'].flatMap((name) => ['e2e', 'integration'].map((suite) => [file, name, suite]))));
  });
});

describe('two callbacks of one name', () => {
  it('marks touched only the branches of the callback the change is in', () => {
    const branch = (startLine: number, occurrence: number): CoveringRegion =>
      ({ ...callback(startLine, startLine, []), kind: 'branch', address: `panel/when.arg0\0if#0/then\0${occurrence}` });
    const area = growArea([reading('unit', [callback(5, 8, [draws]), branch(6, 1), callback(10, 13, [draws], 2), branch(11, 2)], {
      touched: new Map([[FILE, [{ start: 7, end: 7 }]]]),
    })], { packages, limit: 3 });

    expect(area.unguarded.map((region) => [region.startLine, region.role]).sort()).toEqual([[6, 'touched'], [11, 'area']].sort());
  });
});
