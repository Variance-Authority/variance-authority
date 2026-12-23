import { describe, expect, it } from 'vitest';
import { countCoverage, coverageChange, textAsks, type RegionText, type SuiteChange } from './coverage-count.js';
import type { ExecutionBlock, ExecutionIndex, ExecutionModule } from './reverse.js';

const A = { id: 'a.test.ts > one', file: 'a.test.ts', name: 'one', stopped: false };
const B = { id: 'b.test.ts > two', file: 'b.test.ts', name: 'two', stopped: false };

/** No file changed between the two texts. */
const UNCHANGED = { diff: new Map() };

function block(name: string, tests: readonly number[], extra: Partial<ExecutionBlock> = {}): ExecutionBlock {
  return {
    kind: 'function', name, path: 'entry', startLine: 1, endLine: 3, source: true,
    crossings: tests.map((test) => ({ test, distance: 0 })),
    ...extra,
  };
}

function index(...modules: ExecutionModule[]): ExecutionIndex {
  return { tests: [A, B], modules };
}

function module(file: string, ...blocks: ExecutionBlock[]): ExecutionModule {
  return { file, blocks };
}

describe('how much of what the suites loaded each suite ran', () => {
  it('counts every suite over the regions any suite loaded, and the overlap by kind', () => {
    const unit = index(module('src/total.ts', block('apply', [0]), block('round', [0]), block('clamp', [])));
    const e2e = index(
      module('src/total.ts', block('apply', [1]), block('round', []), block('clamp', [])),
      module('src/pay.ts', block('charge', [0])),
    );

    const count = countCoverage([
      { name: 'unit', kind: 'unit', index: unit },
      { name: 'checkout', kind: 'e2e', index: e2e },
    ]);

    expect(count).toMatchObject({ regions: 4, files: 2, run: 3, load: 0, none: 1, unjoined: 0 });
    expect(count.suites.map((suite) => [suite.name, suite.run, suite.regions])).toEqual([
      ['unit', 2, 3],
      ['checkout', 2, 4],
    ]);
    expect(count.overlap).toEqual({ several: 1, alone: { unit: 1, e2e: 1 } });
  });

  it('counts two suites of one kind as one kind', () => {
    const one = index(module('src/total.ts', block('apply', [0])));
    const two = index(module('src/total.ts', block('apply', [1])));

    const count = countCoverage([
      { name: 'checkout', kind: 'e2e', index: one },
      { name: 'account', kind: 'e2e', index: two },
    ]);

    expect(count.overlap).toEqual({ several: 0, alone: { e2e: 1 } });
  });

  it('counts a region that ran only while its module evaluated apart from one a case called into', () => {
    const record = index(module(
      'src/total.ts',
      block('<module>', [], { loaded: true }),
      block('init', [0], { crossings: [{ test: 0, distance: 0, loaded: true }] }),
      block('apply', [0]),
    ));

    expect(countCoverage([{ index: record }])).toMatchObject({ regions: 3, run: 1, load: 2, none: 0 });
  });

  it('counts a region a case ran only in another text as not run, and as loaded where another case loaded it', () => {
    const record = index(module(
      'src/total.ts',
      block('apply', [], { crossings: [{ test: 0, distance: 0, overwritten: true }] }),
      block('round', [], { crossings: [{ test: 0, distance: 0, overwritten: true }, { test: 1, distance: 0, loaded: true }] }),
    ));

    expect(countCoverage([{ index: record }])).toMatchObject({ regions: 2, run: 0, load: 1, none: 1 });
  });

  it('counts no region that has no source of its own', () => {
    const record = index(module('src/total.ts', block('apply', [0]), block('lowered', [0], { source: false })));

    expect(countCoverage([{ index: record }])).toMatchObject({ regions: 1, run: 1 });
  });

  it('prints no overlap for one record with no kind', () => {
    const count = countCoverage([{ index: index(module('src/total.ts', block('apply', [0]))) }]);

    expect(count.overlap).toBeUndefined();
    expect(count.suites).toEqual([{ run: 1, load: 0, regions: 1 }]);
  });

  it('counts a region two suites cut differently as not joined, under each suite that holds it', () => {
    const unit = index(module('src/total.ts', block('apply', [0]), block('apply', [0], { path: 'entry/if#0/then', kind: 'branch' })));
    const e2e = index(module('src/total.ts', block('apply', [1])));

    const count = countCoverage([
      { name: 'unit', kind: 'unit', index: unit },
      { name: 'checkout', kind: 'e2e', index: e2e },
    ]);

    expect(count).toMatchObject({ regions: 2, run: 2, unjoined: 1 });
    expect(count.overlap).toEqual({ several: 1, alone: { unit: 1, e2e: 0 } });
  });

  it('parts what ran by the text each test file ran it over: one test file over this text vouches for the region', () => {
    const record = index(module('src/total.ts', block('apply', [0, 1]), block('round', [0]), block('clamp', [1]), block('idle', [])));
    const verdicts: Record<string, RegionText> = {
      'apply a.test.ts': 'older', 'apply b.test.ts': 'this',
      'round a.test.ts': 'older',
      'clamp b.test.ts': { unknown: 'the text b.test.ts ran over is not kept' },
    };

    const count = countCoverage([{ name: 'unit', kind: 'unit', index: record, textOf: (_file, region, test) => verdicts[`${region.name} ${test}`]! }]);

    expect(count).toMatchObject({ run: 3, over: { this: 1, older: 1, notKnown: 1, why: ['the text b.test.ts ran over is not kept'] } });
    expect(count.suites).toEqual([{ name: 'unit', kind: 'unit', run: 3, load: 0, regions: 4, over: { this: 1, older: 1, notKnown: 1 } }]);
  });

  it('counts a region as older across suites only when no suite ran it over this text', () => {
    const one = index(module('src/total.ts', block('apply', [0]), block('round', [0])));
    const two = index(module('src/total.ts', block('apply', [1]), block('round', [1])));
    const older = (_file: string, region: ExecutionBlock): RegionText => (region.name === 'round' ? 'older' : 'this');

    const count = countCoverage([
      { name: 'unit', kind: 'unit', index: one, textOf: older },
      { name: 'checkout', kind: 'e2e', index: two, textOf: () => 'older' },
    ]);

    expect(count.over).toEqual({ this: 1, older: 1, notKnown: 0, why: [] });
    expect(count.suites.map((suite) => suite.over)).toEqual([{ this: 1, older: 1, notKnown: 0 }, { this: 0, older: 2, notKnown: 0 }]);
  });

  it('counts a region as not known, never as this text, where a suite that ran it does not say which text it ran', () => {
    const one = index(module('src/total.ts', block('apply', [0]), block('round', [0])));
    const two = index(module('src/total.ts', block('apply', [1])));

    const count = countCoverage([
      { name: 'unit', kind: 'unit', index: one, textOf: () => 'older' },
      { name: 'checkout', kind: 'e2e', index: two },
    ]);

    expect(count.over).toEqual({ this: 0, older: 1, notKnown: 1, why: ['the suite `checkout` does not say which text it ran'] });
    expect(count.suites.map((suite) => suite.over)).toEqual([{ this: 0, older: 2, notKnown: 0 }, { this: 0, older: 0, notKnown: 1 }]);
  });

  it('asks no text of a region only loaded, or ran in another text, and says beforehand which it asks', () => {
    const record = index(module(
      'src/total.ts',
      block('<module>', [], { loaded: true, crossings: [{ test: 0, distance: 0, loaded: true }] }),
      block('apply', [], { crossings: [{ test: 0, distance: 0, overwritten: true }, { test: 1, distance: 0 }] }),
    ));
    const asked: string[] = [];

    const count = countCoverage([{ index: record, textOf: (_file, region, test) => (asked.push(`${region.name} ${test}`), 'older') }]);

    expect(asked).toEqual(['apply b.test.ts']);
    expect(count.over).toEqual({ this: 0, older: 1, notKnown: 0, why: [] });
    expect(textAsks(record)).toEqual(new Map([['src/total.ts', new Set(['b.test.ts'])]]));
  });

  it('has no split when no suite says which text it ran', () => {
    const count = countCoverage([{ index: index(module('src/total.ts', block('apply', [0]))) }]);

    expect(count.over).toBeUndefined();
    expect(count.suites[0]!.over).toBeUndefined();
  });

  it.todo('tells a source file a seam loaded and chose not to instrument from one no suite loaded — needs each seam to publish which files it would instrument, so the count is not a guess at its include and exclude patterns');
});

describe('what changed one suite\'s count', () => {
  function sums(change: SuiteChange): { run: number; regions: number } {
    return {
      run: change.gained + change.unknownBefore - change.lost - change.hidden - change.unmeasured + change.written.run - change.deleted.run + change.arrived.run - change.departed.run + change.unplaced.now.run - change.unplaced.base.run,
      regions: change.written.regions - change.deleted.regions + change.arrived.regions - change.departed.regions + change.unplaced.now.regions - change.unplaced.base.regions,
    };
  }

  it('is the motion plus the regions written and deleted, and the parts add up to the change in the count', () => {
    const base = index(
      module('src/total.ts', block('apply', [0]), block('round', []), block('gone', [1])),
      module('src/old.ts', block('legacy', [0]), block('unused', [])),
    );
    const now = index(
      module('src/total.ts', block('apply', []), block('round', [1]), block('fresh', [0]), block('idle', [])),
      module('src/new.ts', block('shiny', [1])),
    );

    const change = coverageChange(base, now, UNCHANGED);
    const [was] = countCoverage([{ index: base }]).suites;
    const [is] = countCoverage([{ index: now }]).suites;

    expect(change).toMatchObject({
      gained: 1,
      lost: 1,
      written: { regions: 2, run: 1 },
      deleted: { regions: 1, run: 1 },
      arrived: { regions: 1, run: 1, files: ['src/new.ts'] },
      departed: { regions: 2, run: 1, files: ['src/old.ts'], ran: ['src/old.ts'] },
    });
    expect(sums(change)).toEqual({ run: is!.run - was!.run, regions: is!.regions - was!.regions });
  });

  it('counts apart the regions a case marked in either record may run there, and the parts still add up', () => {
    const marked = (held: ExecutionBlock, test: number): ExecutionBlock => ({ ...held, crossings: [{ test, distance: 0, overwritten: true }] });
    const base = index(
      module('src/total.ts', marked(block('apply', []), 0), block('round', [0])),
      module('src/tax.ts', marked(block('rate', []), 0), block('band', [1])),
    );
    const now = index(
      module('src/total.ts', block('apply', [0]), block('round', [0])),
      module('src/tax.ts', block('rate', []), marked(block('band', []), 1)),
    );

    const change = coverageChange(base, now, UNCHANGED);

    expect(change).toMatchObject({ gained: 0, lost: 0, unmeasured: 1, unknownBefore: 1 });
    expect(change.files).toEqual([{ file: 'src/tax.ts', started: 0, stopped: 1 }, { file: 'src/total.ts', started: 1, stopped: 0 }]);
    const [was] = countCoverage([{ index: base }]).suites;
    const [is] = countCoverage([{ index: now }]).suites;
    expect(sums(change).run).toBe(is!.run - was!.run);
  });

  it('names each source file with the regions that started and stopped running in it, and they add up to the suite', () => {
    const base = index(
      module('src/total.ts', block('apply', [0]), block('round', []), block('gone', [1])),
      module('src/old.ts', block('legacy', [0]), block('unused', [])),
      module('src/still.ts', block('steady', [0])),
    );
    const now = index(
      module('src/total.ts', block('apply', []), block('round', [1]), block('fresh', [0]), block('idle', [])),
      module('src/new.ts', block('shiny', [1])),
      module('src/still.ts', block('steady', [1])),
    );

    const change = coverageChange(base, now, UNCHANGED);

    // `steady` changed the case that runs it, not whether it runs: no file row.
    expect(change.files).toEqual([
      { file: 'src/new.ts', started: 1, stopped: 0 },
      { file: 'src/old.ts', started: 0, stopped: 1 },
      { file: 'src/total.ts', started: 2, stopped: 2 },
    ]);
    const total = (side: 'started' | 'stopped') => change.files.reduce((sum, file) => sum + file[side], 0);
    expect(total('started') - total('stopped')).toBe(sums(change).run);
  });

  it('counts a region whose kind changed under one address as deleted and written, since the motion never paired it', () => {
    const base = index(module('src/total.ts', block('apply', [0])));
    const now = index(module('src/total.ts', block('apply', [0], { kind: 'method' })));

    const change = coverageChange(base, now, UNCHANGED);

    expect(change).toMatchObject({ gained: 0, lost: 0, written: { regions: 1, run: 1 }, deleted: { regions: 1, run: 1 } });
    expect(sums(change)).toEqual({ run: 0, regions: 0 });
  });

  it.each([
    ['several lines', { startLine: 5, endLine: 8 }, [{ startLine: 5, endLine: 7 }, { startLine: 8, endLine: 11 }], { oldStart: 6, oldCount: 1, newStart: 6, newCount: 4 }],
    ['one line', { startLine: 5, endLine: 5 }, [{ startLine: 5, endLine: 5 }, { startLine: 6, endLine: 6 }], { oldStart: 5, oldCount: 1, newStart: 5, newCount: 2 }],
  ])('counts a callback of %s apart when the edit leaves two of its name, neither gone nor added, and still adds up', (_lines, was, is, hunk) => {
    const base = index(module('src/panel.ts', block('panel/when.arg0', [0], was)));
    const now = index(module('src/panel.ts', block('panel/when.arg0', [], is[0]), block('panel/when.arg0', [0], is[1])));

    const change = coverageChange(base, now, { diff: new Map([['src/panel.ts', [hunk]]]) });

    expect(change).toMatchObject({
      gained: 0, lost: 0, hidden: 0, unmeasured: 0, written: { regions: 0, run: 0 }, deleted: { regions: 0, run: 0 },
      unplaced: { base: { regions: 1, run: 1 }, now: { regions: 2, run: 1 } }, files: [], testFiles: [],
    });
    expect(sums(change)).toEqual({ run: 0, regions: 1 });
  });

  it('counts a loss behind a stopped case as hidden, and still adds up', () => {
    const base = index(module('src/total.ts', block('apply', [0, 1])));
    const now: ExecutionIndex = { tests: [A, { ...B, stopped: true }], modules: [module('src/total.ts', block('apply', []))] };

    const change = coverageChange(base, now, UNCHANGED);

    expect(change).toMatchObject({ hidden: 1, lost: 0 });
    expect(sums(change).run).toBe(-1);
  });
});
