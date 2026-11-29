import { describe, expect, it } from 'vitest';
import { relationsOfFiles } from '@variance-authority/core/relate';
import { coveringChange } from './covering-change.js';
import {
  coveringTests,
  coveringTestsInFile,
  ranWhileLoading,
  type ExecutionIndex,
} from './reverse.js';

const index: ExecutionIndex = {
  tests: [
    { id: 'guest', file: 'test/cart.test.ts', name: 'uses the guest price' },
    { id: 'other-staff', file: 'test/other.test.ts', name: 'applies the staff discount' },
    { id: 'staff', file: 'test/cart.test.ts', name: 'applies the staff discount' },
  ],
  modules: [{
    file: 'src/cart/total.ts',
    blocks: [
      {
        kind: 'function',
        name: 'priceOf',
        path: 'entry',
        startLine: 1,
        endLine: 10,
        source: true,
        crossings: [
          { test: 0, distance: 5 },
          { test: 2, distance: 3 },
          { test: 1, distance: 4 },
          { test: 2, distance: 2 },
        ],
      },
      {
        kind: 'branch',
        name: 'priceOf',
        path: 'if#0/then',
        startLine: 3,
        endLine: 5,
        source: true,
        crossings: [{ test: 2, distance: 3 }],
      },
      {
        kind: 'branch',
        name: 'priceOf',
        path: 'if#0/else',
        startLine: 6,
        endLine: 8,
        source: false,
        crossings: [{ test: 0, distance: 6 }],
      },
      {
        kind: 'statement',
        name: 'unreached',
        path: 'statement#0',
        startLine: 12,
        endLine: 12,
        source: true,
        crossings: [],
      },
    ],
  }],
};

describe('coveringTests', () => {
  it('answers a line from its innermost real source region', () => {
    expect(coveringTests(index, { file: 'src/cart/total.ts', line: 4 })).toEqual([
      {
        id: 'staff',
        file: 'test/cart.test.ts',
        name: 'applies the staff discount',
        distance: 3,
      },
    ]);
  });

  it('answers a function with named tests ordered by their minimum depth', () => {
    expect(coveringTests(index, { file: 'src/cart/total.ts', function: 'priceOf' })).toEqual([
      {
        id: 'staff',
        file: 'test/cart.test.ts',
        name: 'applies the staff discount',
        distance: 2,
      },
      {
        id: 'other-staff',
        file: 'test/other.test.ts',
        name: 'applies the staff discount',
        distance: 4,
      },
      {
        id: 'guest',
        file: 'test/cart.test.ts',
        name: 'uses the guest price',
        distance: 5,
      },
    ]);
  });

  it('returns no claim for source the index does not cover', () => {
    expect(coveringTests(index, { file: 'src/cart/total.ts', line: 20 })).toEqual([]);
    expect(coveringTests(index, { file: 'src/cart/total.ts', function: 'missing' })).toEqual([]);
  });

  it.each([0, -1, 1.5])('names no case for line %s, which is no line of a file', (line) => {
    expect(coveringTests(index, { file: 'src/cart/total.ts', line })).toEqual([]);
  });
});

describe('coveringTestsInFile', () => {
  it('answers every indexed line as compact ranges', () => {
    const ranges = coveringTestsInFile(index, 'src/cart/total.ts');
    expect(ranges).toEqual([
      {
        // Line 3 opens the branch, and its condition is `priceOf`'s text.
        startLine: 1,
        endLine: 3,
        tests: [
          {
            id: 'staff',
            file: 'test/cart.test.ts',
            name: 'applies the staff discount',
            distance: 2,
          },
          {
            id: 'other-staff',
            file: 'test/other.test.ts',
            name: 'applies the staff discount',
            distance: 4,
          },
          {
            id: 'guest',
            file: 'test/cart.test.ts',
            name: 'uses the guest price',
            distance: 5,
          },
        ],
      },
      {
        startLine: 4,
        endLine: 5,
        tests: [{
          id: 'staff',
          file: 'test/cart.test.ts',
          name: 'applies the staff discount',
          distance: 3,
        }],
      },
      {
        startLine: 6,
        endLine: 10,
        tests: [
          {
            id: 'staff',
            file: 'test/cart.test.ts',
            name: 'applies the staff discount',
            distance: 2,
          },
          {
            id: 'other-staff',
            file: 'test/other.test.ts',
            name: 'applies the staff discount',
            distance: 4,
          },
          {
            id: 'guest',
            file: 'test/cart.test.ts',
            name: 'uses the guest price',
            distance: 5,
          },
        ],
      },
      { startLine: 12, endLine: 12, tests: [] },
    ]);
    for (const range of ranges) {
      for (let line = range.startLine; line <= range.endLine; line += 1) {
        expect(range.tests).toEqual(coveringTests(index, {
          file: 'src/cart/total.ts',
          line,
        }));
      }
    }
  });

  it('returns no claim for a file absent from the index', () => {
    expect(coveringTestsInFile(index, 'src/missing.ts')).toEqual([]);
  });
});

/**
 * A line that opens a branch holds the condition, and the region around the
 * branch evaluates it: an edit there is selected for every case that reached
 * the line, so `covering` names every one of them.
 */
describe('a line that opens a branch inside another', () => {
  // 1 function fetchQuery(options) {
  // 2   if (!options.queryFn) {
  // 3     const observer = observers.find(hasQueryFn)
  // 4     if (observer) {
  // 5       setOptions(observer.options)
  // 6     }
  // 7   }
  // 8 }
  const nested: ExecutionIndex = {
    tests: [
      { id: 'from-observer', file: 'test/query.test.ts', name: 'uses queryFn from an observer' },
      { id: 'missing', file: 'test/query.test.ts', name: 'throws when no queryFn is defined' },
      { id: 'given', file: 'test/query.test.ts', name: 'uses the queryFn it was given' },
    ],
    modules: [{
      file: 'src/query.ts',
      blocks: [
        { kind: 'function', name: 'fetchQuery', path: 'entry', startLine: 1, endLine: 8, source: true, crossings: [{ test: 0, distance: 0 }, { test: 1, distance: 0 }, { test: 2, distance: 0 }] },
        { kind: 'branch', name: 'fetchQuery', path: 'if#0/then', startLine: 2, endLine: 7, source: true, crossings: [{ test: 0, distance: 0 }, { test: 1, distance: 0 }] },
        { kind: 'branch', name: 'fetchQuery', path: 'if#0/then/if#0/then', startLine: 4, endLine: 6, source: true, crossings: [{ test: 0, distance: 0 }] },
        // The `else` nobody wrote, placed at the brace that closes its `if`.
        { kind: 'branch', name: 'fetchQuery', path: 'if#0/then/if#0/else', startLine: 6, endLine: 6, source: false, crossings: [{ test: 1, distance: 0 }] },
        { kind: 'branch', name: 'fetchQuery', path: 'if#0/else', startLine: 7, endLine: 7, source: false, crossings: [{ test: 2, distance: 0 }] },
      ],
    }],
  };
  const at = (line: number) => coveringTests(nested, { file: 'src/query.ts', line }).map((test) => test.id);

  it('names every case that evaluated the condition, not only the cases that took the branch', () => {
    expect(at(3)).toEqual(['missing', 'from-observer']);
    expect(at(4)).toEqual(['missing', 'from-observer']);
    expect(at(5)).toEqual(['from-observer']);
  });

  it('gives the brace that closes a branch to the cases that took either side of it', () => {
    // An edit there is charged to the branch and to the unwritten `else` on
    // that line, and to nothing around them.
    expect(at(6)).toEqual(['missing', 'from-observer']);
    expect(at(7)).toEqual(['missing', 'from-observer', 'given']);
  });

  it('answers the line in the file listing as it answers the line alone', () => {
    const ranges = coveringTestsInFile(nested, 'src/query.ts');

    expect(ranges.map((range) => [range.startLine, range.endLine, range.tests.map((test) => test.id)])).toEqual([
      [1, 2, ['missing', 'from-observer', 'given']],
      [3, 4, ['missing', 'from-observer']],
      [5, 5, ['from-observer']],
      [6, 6, ['missing', 'from-observer']],
      [7, 8, ['missing', 'from-observer', 'given']],
    ]);
  });
});

/**
 * The reading a review asks for, and the three ways a changed file has no rows.
 *
 * Every case here is one a reviewer would otherwise read as *covered*: a region
 * whose only visitors were carried in by module evaluation, a file the run
 * never loaded, and the test file the reviewer just edited — which has no
 * module row anywhere and is the file a per-case reading is asked about most.
 */
describe('coveringChange', () => {
  const changed = (file: string, start: number, end: number) =>
    new Map([[file, [{ start, end }]]]);

  it('splits the cases that called into a region from the ones evaluation carried in', () => {
    const [file] = coveringChange({
      tests: index.tests,
      modules: [{
        file: 'src/cart/total.ts',
        blocks: [{
          kind: 'function', name: 'priceOf', path: 'entry', startLine: 1, endLine: 10, source: true,
          crossings: [{ test: 0, distance: 2 }, { test: 1, distance: 0, loaded: true }],
        }],
      }],
    }, changed('src/cart/total.ts', 4, 4));

    expect(file?.regions[0]?.tests.map((test) => test.id)).toEqual(['guest']);
    expect(file?.regions[0]?.passengers?.map((test) => test.id)).toEqual(['other-staff']);
  });

  it('drops only what a mocked module did while it evaluated, and keeps what a case called', () => {
    // Both test files mock `total.ts`. `other.test.ts` was only on the blocks
    // while the runner evaluated the real module to shape its automock; a case
    // in `cart.test.ts` called in after the mock was installed, so the real
    // module ran for it.
    const mocked = ['test/cart.test.ts', 'test/other.test.ts'];
    const relations = relationsOfFiles(
      [{ file: 'src/cart/total.ts' }, ...mocked.map((file) => ({ file, edges: [{ to: 'src/cart/total.ts', kind: 'imports' as const }] }))],
      { shadows: new Map(mocked.map((file) => [file, ['src/cart/total.ts']])) },
    );
    const [file] = coveringChange({
      tests: index.tests,
      modules: [{
        file: 'src/cart/total.ts',
        blocks: [{
          kind: 'function', name: 'priceOf', path: 'entry', startLine: 1, endLine: 10, source: true,
          crossings: [{ test: 0, distance: 2 }, { test: 1, distance: 0, loaded: true }, { test: 2, distance: 0, loaded: true }],
        }],
      }],
    }, changed('src/cart/total.ts', 4, 4), { relations });

    expect(file?.regions[0]?.tests.map((test) => test.file)).toEqual(['test/cart.test.ts']);
    expect(file?.regions[0]?.passengers).toEqual([]);
  });

  it('reports a changed region no case entered rather than leaving it out', () => {
    const [file] = coveringChange(index, changed('src/cart/total.ts', 12, 12));

    expect(file?.regions.map((region) => [region.name, region.tests.length])).toEqual([
      ['unreached', 0],
    ]);
  });

  it('separates a file the run never loaded from a file whose regions nobody entered', () => {
    const [file] = coveringChange(index, changed('src/missing.ts', 1, 3));

    expect(file).toEqual({ file: 'src/missing.ts', recorded: false, regions: [], cases: [] });
  });

  it('names the cases a changed test file declares, which have no module row anywhere', () => {
    const [file] = coveringChange(index, changed('test/cart.test.ts', 1, 40));

    expect(file?.recorded).toBe(false);
    expect(file?.cases.map((test) => test.id)).toEqual(['guest', 'staff']);
  });

  it('keeps a region the change only overlaps at one end', () => {
    const [file] = coveringChange(index, changed('src/cart/total.ts', 10, 11));

    expect(file?.regions.map((region) => [region.startLine, region.endLine])).toEqual([[1, 10]]);
  });
});

describe('a region that ran while its module evaluated', () => {
  // `total.ts` sets a constant at load; `guest` then calls `priceOf`. The flag
  // says the constant ran, and credits it to no case.
  const loadedIndex: ExecutionIndex = {
    tests: index.tests,
    modules: [{
      file: 'src/cart/total.ts',
      blocks: [
        { kind: 'statement', name: 'RATE', path: 'statement#0', startLine: 1, endLine: 1, source: true, loaded: true, crossings: [] },
        { kind: 'function', name: 'priceOf', path: 'entry', startLine: 3, endLine: 9, source: true, crossings: [{ test: 0, distance: 0 }] },
      ],
    }],
  };
  const importers = (files: readonly string[], shadowing: readonly string[] = []) => relationsOfFiles(
    [{ file: 'src/cart/total.ts' }, ...files.map((file) => ({ file, edges: [{ to: 'src/cart/total.ts', kind: 'imports' as const }] }))],
    { shadows: new Map(shadowing.map((file) => [file, ['src/cart/total.ts']])) },
  );
  const at = { file: 'src/cart/total.ts', line: 1 };
  const change = new Map([['src/cart/total.ts', [{ start: 1, end: 1 }]]]);

  it('says so, and names no case without a file graph', () => {
    expect(ranWhileLoading(loadedIndex, at)).toBe(true);
    expect(ranWhileLoading(loadedIndex, { file: 'src/cart/total.ts', line: 4 })).toBe(false);
    expect(coveringTests(loadedIndex, at)).toEqual([]);
    expect(coveringChange(loadedIndex, change)[0]?.regions[0]?.passengers).toBeUndefined();
  });

  it('names every case whose file imports the module, by the file graph', () => {
    const relations = importers(['test/cart.test.ts', 'test/other.test.ts']);

    expect(coveringTests(loadedIndex, at, { relations }).map((test) => [test.id, test.loaded])).toEqual([
      ['staff', true],
      ['guest', true],
      ['other-staff', true],
    ]);
    expect(coveringChange(loadedIndex, change, { relations })[0]?.regions[0]?.passengers?.map((test) => test.id))
      .toEqual(['staff', 'guest', 'other-staff']);
  });

  it('leaves out a case whose file mocked the module', () => {
    const relations = importers(['test/cart.test.ts', 'test/other.test.ts'], ['test/other.test.ts']);

    expect(coveringTests(loadedIndex, at, { relations }).map((test) => test.id)).toEqual(['staff', 'guest']);
  });

  it('leaves out a case whose file imports the module for its types alone', () => {
    // Nothing behind `import type` runs, so `other.test.ts` never evaluated the module.
    const relations = relationsOfFiles([
      { file: 'src/cart/total.ts' },
      { file: 'test/cart.test.ts', edges: [{ to: 'src/cart/total.ts', kind: 'imports' }] },
      { file: 'test/other.test.ts', edges: [{ to: 'src/cart/total.ts', kind: 'type' }] },
    ]);

    expect(coveringTests(loadedIndex, at, { relations }).map((test) => test.id)).toEqual(['staff', 'guest']);
  });

  it('has no answer when the graph names none of the recorded cases', () => {
    // A browser spec reaches a page-side module through the page, never an
    // import: somebody loaded it, and the graph cannot say who.
    const relations = importers(['src/app.ts']);

    expect(coveringTests(loadedIndex, at, { relations })).toEqual([]);
    expect(coveringChange(loadedIndex, change, { relations })[0]?.regions[0]?.passengers).toBeUndefined();
  });

  // Cut to `other.test.ts`'s case: the module's constant, which no case is credited with.
  const cut: ExecutionIndex = { tests: [index.tests[1]!], modules: [{ ...loadedIndex.modules[0]!, blocks: [loadedIndex.modules[0]!.blocks[0]!] }] };

  it('says no chosen case loaded the module when the graph names recorded loaders outside the cut', () => {
    const relations = importers(['test/cart.test.ts']);

    expect(coveringChange(cut, change, { relations, uncut: loadedIndex })[0]?.regions[0]?.passengers).toEqual([]);
  });

  it('has no answer under a cut when the graph names none of the recorded cases at all', () => {
    // A browser spec that reached the module through the page may be the chosen one.
    const relations = importers(['src/app.ts']);

    expect(coveringChange(cut, change, { relations, uncut: loadedIndex })[0]?.regions[0]?.passengers).toBeUndefined();
  });

  it('keeps a caller as a caller when its file also loaded the module', () => {
    const relations = importers(['test/cart.test.ts']);
    const whole = coveringTestsInFile(loadedIndex, 'src/cart/total.ts', { relations });

    expect(whole?.map((range) => [range.startLine, range.loaded, range.tests.map((test) => test.id)])).toEqual([
      [1, true, ['staff', 'guest']],
      [3, undefined, ['guest']],
    ]);
  });
});

