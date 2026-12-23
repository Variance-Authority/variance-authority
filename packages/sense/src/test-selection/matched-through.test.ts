import { describe, expect, it } from 'vitest';
import { matchedThrough } from './paired-regions.js';
import { hunksByFile, type Hunk } from './placed.js';
import type { ExecutionBlock, ExecutionModule } from './reverse.js';

function block(name: string, startLine: number, endLine: number, path = 'entry'): ExecutionBlock {
  return { kind: 'function', name, path, startLine, endLine, source: true, crossings: [] };
}

function module(blocks: readonly ExecutionBlock[]): ExecutionModule {
  return { file: 'src/total.ts', blocks };
}

// Lines 1-3 removed, and line 10 rewritten in place.
const HUNKS: readonly Hunk[] = [
  { oldStart: 1, oldCount: 3, newStart: 0, newCount: 0 },
  { oldStart: 10, oldCount: 1, newStart: 7, newCount: 1 },
];

describe('regions paired through the diff between two texts', () => {
  it('pairs a row the edit left whole with the region on the lines it moved to, of its own path first', () => {
    const kept = block('kept', 5, 7);
    const theirs = block('kept', 2, 4, 'other');
    const ours = block('kept', 2, 4);

    expect(matchedThrough(module([kept]), module([theirs, ours]), HUNKS).pairs).toEqual([[kept, ours]]);
  });

  it('pairs a row the edit touched with the region between its own first and last lines, whatever else has its name', () => {
    const edited = block('edited', 9, 11);
    const near = block('edited', 6, 8);
    const far = block('edited', 8, 8);

    expect(matchedThrough(module([edited]), module([far, near]), HUNKS).pairs).toEqual([[edited, near]]);
  });

  it('pairs a row the edit touched with no region of another shape, such as its own `if`\'s other branch', () => {
    const otherwise = block('edited', 9, 11, 'if#0/else');
    const then = block('edited', 6, 8, 'if#0/then');

    expect(matchedThrough(module([otherwise]), module([then]), HUNKS).pairs).toEqual([]);
  });

  it('pairs a row the edit touched with its branch wrapped one level deeper, as a new enclosing `if` leaves it', () => {
    const wrapped = block('edited', 9, 11, 'if#0/then');
    const inside = block('edited', 6, 8, 'if#0/then/if#0/then');

    expect(matchedThrough(module([wrapped]), module([inside]), HUNKS).pairs).toEqual([[wrapped, inside]]);
  });

  it('says a row unplaced beside the two regions an edit left of it, and pairs it with neither', () => {
    const panel = block('panel', 3, 12);
    const recorded = block('panel/when.arg0', 5, 8);
    const now = [block('panel', 3, 15), block('panel/when.arg0', 5, 7), block('panel/when.arg0', 8, 11)];

    expect(matchedThrough(module([panel, recorded]), module(now), [{ oldStart: 6, oldCount: 1, newStart: 6, newCount: 4 }])).toEqual({
      pairs: [[panel, now[0]]], mismatched: [], unplaced: [{ rows: [recorded], candidates: [now[1], now[2]] }],
    });
  });

  it('says a one-line row unplaced where the edit wrote two lines for its one', () => {
    const recorded = block('panel/when.arg0', 5, 5);
    const now = [block('panel/when.arg0', 5, 5), block('panel/when.arg0', 6, 6)];

    expect(matchedThrough(module([recorded]), module(now), [{ oldStart: 5, oldCount: 1, newStart: 5, newCount: 2 }])).toEqual({
      pairs: [], mismatched: [], unplaced: [{ rows: [recorded], candidates: now }],
    });
  });

  it('pairs two rows that share the one line an edit rewrote with the two regions on it, each at its own turn', () => {
    const recorded = [block('anon#0', 5, 5), block('anon#1', 5, 5)];
    const now = [block('anon#0', 5, 5), block('anon#1', 5, 5)];

    expect(matchedThrough(module(recorded), module(now), [{ oldStart: 5, oldCount: 1, newStart: 5, newCount: 1 }])).toEqual({
      pairs: [[recorded[0], now[0]], [recorded[1], now[1]]], mismatched: [], unplaced: [],
    });
  });

  it('pairs each of two rows one edit touched with the region at its own turn', () => {
    const first = block('panel/when.arg0', 5, 5);
    const second = block('panel/when.arg0', 6, 6);
    const now = [block('panel/when.arg0', 5, 5), block('panel/when.arg0', 6, 6)];

    expect(matchedThrough(module([first, second]), module(now), [{ oldStart: 5, oldCount: 2, newStart: 5, newCount: 2 }])).toEqual({
      pairs: [[first, now[0]], [second, now[1]]], mismatched: [], unplaced: [],
    });
  });

  it('leaves a sibling no edit touched its own region, and says only the edited row unplaced', () => {
    const still = block('panel/when.arg0', 1, 2);
    const edited = block('panel/when.arg0', 5, 5);
    const now = [block('panel/when.arg0', 1, 2), block('panel/when.arg0', 5, 5), block('panel/when.arg0', 6, 6)];

    expect(matchedThrough(module([still, edited]), module(now), [{ oldStart: 5, oldCount: 1, newStart: 5, newCount: 2 }])).toEqual({
      pairs: [[still, now[0]]], mismatched: [], unplaced: [{ rows: [edited], candidates: [now[1], now[2]] }],
    });
  });

  it('pairs a row the edit left alone with the region it wrote a line into, against its last', () => {
    const recorded = block('pay', 5, 5, 'if#0/after');
    const grown = block('pay', 5, 6, 'if#0/after');
    const hunks = [{ oldStart: 5, oldCount: 0, newStart: 6, newCount: 1 }];

    expect(matchedThrough(module([recorded]), module([grown]), hunks)).toEqual({ pairs: [[recorded, grown]], mismatched: [], unplaced: [] });
    const second = block('pay', 5, 7, 'if#1/after');
    expect(matchedThrough(module([recorded]), module([second, grown]), hunks)).toEqual({
      pairs: [], mismatched: [], unplaced: [{ rows: [recorded], candidates: [second, grown] }],
    });
  });

  it('pairs nothing with a row the edit removed, nor with one whose name stands only on other lines', () => {
    const gone = block('gone', 1, 3);
    const stray = block('stray', 5, 5);
    const edited = block('edited', 9, 11);

    const now = module([block('gone', 1, 3), block('stray', 30, 30), block('edited', 40, 42)]);

    expect(matchedThrough(module([gone, stray, edited]), now, HUNKS)).toEqual({
      pairs: [], mismatched: [], unplaced: [],
    });
  });

  it('pairs an edited row with the region on its lines when another edit writes one of its name elsewhere', () => {
    const recorded = block('panel/when.arg0', 5, 5);
    const now = [block('panel/when.arg0', 5, 5), block('panel/when.arg0', 7, 7)];
    const hunks = [{ oldStart: 5, oldCount: 1, newStart: 5, newCount: 1 }, { oldStart: 6, oldCount: 0, newStart: 7, newCount: 1 }];

    expect(matchedThrough(module([recorded]), module(now), hunks)).toEqual({
      pairs: [[recorded, now[0]]], mismatched: [], unplaced: [],
    });
  });

  it('says two rows unplaced where the edit left one region for them, and offers none from other lines', () => {
    const rows = [block('panel/when.arg0', 5, 5), block('panel/when.arg0', 6, 6)];
    const now = [block('panel/when.arg0', 5, 5), block('panel/when.arg0', 20, 20)];

    expect(matchedThrough(module(rows), module(now), [
      { oldStart: 5, oldCount: 2, newStart: 5, newCount: 1 }, { oldStart: 20, oldCount: 0, newStart: 20, newCount: 1 },
    ])).toEqual({ pairs: [], mismatched: [], unplaced: [{ rows, candidates: [now[0]] }] });
  });
});

describe('the hunks of a diff over many files', () => {
  it('holds a removed file by its old name, an added one by its new name, and not a file it shows no lines of', () => {
    const diff = [
      'diff --git a/src/old.ts b/src/old.ts',
      'deleted file mode 100644',
      '--- a/src/old.ts',
      '+++ /dev/null',
      '@@ -1,2 +0,0 @@',
      'diff --git a/src/new.ts b/src/new.ts',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/src/new.ts',
      '@@ -0,0 +1 @@',
      'diff --git a/bin/run b/bin/run',
      'old mode 100644',
      'new mode 100755',
      '',
    ].join('\n');

    expect([...hunksByFile(diff)]).toEqual([
      ['src/old.ts', [{ oldStart: 1, oldCount: 2, newStart: 0, newCount: 0 }]],
      ['src/new.ts', [{ oldStart: 0, oldCount: 0, newStart: 1, newCount: 1 }]],
    ]);
  });
});

describe('regions that repeat a name, and modules of many regions', () => {
  it('pairs regions that share a name and a path each with its own, in the order the module lists them', () => {
    const rows = [block('map.arg0', 5, 7), block('map.arg0', 5, 7), block('map.arg0', 8, 9)];
    const now = [block('map.arg0', 2, 4), block('map.arg0', 2, 4), block('map.arg0', 5, 6)];

    expect(matchedThrough(module(rows), module(now), HUNKS.slice(0, 1)).pairs).toEqual([[rows[0], now[0]], [rows[1], now[1]], [rows[2], now[2]]]);
  });

  // Reads of a region's first line, counted and not timed, so a busy machine cannot turn it red.
  const reads = (count: number, name: (at: number) => string, path: (at: number) => string, hunks: readonly Hunk[], down: number): number => {
    let read = 0;
    const counted = (at: number, by: number, shape: string): ExecutionBlock => ({
      ...block(name(at), 0, at * 4 + 4 + by, shape), get startLine() { read += 1; return at * 4 + 2 + by; },
    });
    const rows = Array.from({ length: count }, (_, at) => counted(at, 0, path(at)));
    const now = Array.from({ length: count }, (_, at) => counted(at, down, path(at + down)));
    expect(matchedThrough(module(rows), module(now), hunks).pairs).toHaveLength(count);
    return read;
  };
  const above: readonly Hunk[] = [{ oldStart: 1, oldCount: 0, newStart: 2, newCount: 1 }];

  it.each([
    ['share one name under a line inserted above', () => 'map.arg0', () => 'entry', () => above, 1],
    ['are branches a line above renumbered', () => 'total', (at: number) => `if#${at}/then`, () => above, 1],
    ['were each edited', (at: number) => `f${at}`, () => 'entry', (count: number) => Array.from({ length: count }, (_, at) => ({ oldStart: at * 4 + 3, oldCount: 1, newStart: at * 4 + 3, newCount: 1 })), 0],
  ])('reads each region about as often in a module eight times the size, when its regions %s', (_, name, path, hunks, down) => {
    // Sorting alone reads twice as often a region at this size; a scan of every region for each reads eight times.
    expect(reads(1600, name, path, hunks(1600), down) / reads(200, name, path, hunks(200), down)).toBeLessThan(16);
  });
});
