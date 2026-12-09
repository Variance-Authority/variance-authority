import { describe, expect, it } from 'vitest';
import { CrossingSets } from './crossing-sets.js';
import { decodeExecutionIndex } from './execution-format.js';
import { NO_OWNER } from './format-layout.js';
import { CaseLinesBuilder, lineAt, linesOf, lineValue } from './case-lines.js';
import { encodeAsSetExecutionIndex, encodeSetExecutionIndex, openSetColumns, openSetExecutionIndex, type SetExecutionModule } from './execution-set-format.js';
import { blob, column, sections } from './format-layout.js';
import type { ExecutionCrossing } from './reverse.js';

const tests = [
  { id: 'a.test.ts > one', file: 'a.test.ts', name: 'one' },
  { id: 'a.test.ts > two', file: 'a.test.ts', name: 'two' },
];
const shape = { kind: 'function', name: 'total', path: 'total', source: true };

describe('the journey set spelling', () => {
  it('reads a flag for load time and credits only the cases that called in', () => {
    const sets = new CrossingSets(tests.length);
    const bytes = encodeSetExecutionIndex({
      tests,
      modules: [{
        file: 'src/m.ts',
        blocks: [{ ...shape, startLine: 1, endLine: 3 }, { ...shape, startLine: 5, endLine: 7 }],
        called: Uint32Array.of(sets.intern([0]), sets.intern([1])),
        loaded: Uint8Array.of(1, 0),
      }],
      sets: sets.pool(),
    });

    expect(decodeExecutionIndex(bytes).modules[0]?.blocks).toEqual([
      { ...shape, startLine: 1, endLine: 3, loaded: true, crossings: [{ test: 0, distance: 0 }] },
      { ...shape, startLine: 5, endLine: 7, crossings: [{ test: 1, distance: 0 }] },
    ]);
  });

  it('expands each set the regions share into crossings once, for every region holding it', () => {
    const sets = new CrossingSets(tests.length);
    const both = sets.intern([0, 1]);
    const region = (startLine: number) => ({ ...shape, startLine, endLine: startLine + 1 });
    const bytes = encodeSetExecutionIndex({
      tests,
      modules: [
        { file: 'src/a.ts', blocks: [region(1), region(3)], called: Uint32Array.of(both, both), loaded: Uint8Array.of(0, 0) },
        { file: 'src/b.ts', blocks: [region(1)], called: Uint32Array.of(both), loaded: Uint8Array.of(0) },
      ],
      sets: sets.pool(),
    });

    const [first, second, third] = decodeExecutionIndex(bytes).modules.flatMap((module) => module.blocks).map((block) => block.crossings);
    expect(first).toEqual([{ test: 0, distance: 0 }, { test: 1, distance: 0 }]);
    expect(second).toBe(first);
    expect(third).toBe(first);
  });

  it('shares crossings only between regions that also hold the same cases whose crossing is not known', () => {
    const region = (startLine: number, crossings: readonly ExecutionCrossing[]) => ({ ...shape, startLine, endLine: startLine + 1, crossings });
    const index = {
      tests,
      modules: [{
        file: 'src/m.ts',
        blocks: [
          region(1, [{ test: 0, distance: 0 }]),
          region(3, [{ test: 0, distance: 0 }, { test: 1, distance: 0, overwritten: true }]),
          region(5, [{ test: 0, distance: 0 }]),
        ],
      }],
    };

    const [first, second, third] = decodeExecutionIndex(encodeAsSetExecutionIndex(index)).modules[0]!.blocks.map((block) => block.crossings);
    expect([first, second, third]).toEqual(index.modules[0]!.blocks.map((block) => block.crossings));
    expect(second).not.toBe(first);
    expect(third).toBe(first);
  });

  it('keeps a case whose crossing of a region is not known apart from the cases that called in', () => {
    const index = {
      tests,
      modules: [{
        file: 'src/m.ts',
        blocks: [
          { ...shape, startLine: 1, endLine: 3, crossings: [{ test: 0, distance: 0 }, { test: 1, distance: 0, overwritten: true as const }] },
          { ...shape, startLine: 5, endLine: 7, crossings: [{ test: 1, distance: 0 }] },
        ],
      }],
    };
    const bytes = encodeAsSetExecutionIndex(index);

    expect(decodeExecutionIndex(bytes)).toEqual(index);
    expect(openSetColumns(bytes)?.blockOverwritten).toHaveLength(2);
  });

  it('writes no overwritten column for an index that holds no such case, and reads its absence as none', () => {
    const index = { tests, modules: [{ file: 'src/m.ts', blocks: [{ ...shape, startLine: 1, endLine: 3, crossings: [{ test: 0, distance: 0 }] }] }] };
    const bytes = encodeAsSetExecutionIndex(index);

    expect(openSetColumns(bytes)?.blockOverwritten).toBeUndefined();
    expect(decodeExecutionIndex(bytes)).toEqual(index);
  });

  it('keeps whether each case finished, stopped, or could not be told', () => {
    const settled = [
      { id: 'a > one', file: 'a.test.ts', name: 'one', stopped: true },
      { id: 'a > two', file: 'a.test.ts', name: 'two', stopped: false },
      { id: 'a > three', file: 'a.test.ts', name: 'three' },
    ];
    const bytes = encodeSetExecutionIndex({ tests: settled, modules: [], sets: new CrossingSets(3).pool() });

    expect(decodeExecutionIndex(bytes).tests).toEqual(settled);
  });

  it('reads an artifact that recorded who loaded a region as the flag its set implies', () => {
    // Version 2 held a set of loaders per region. `two` loaded the first region
    // and never called it: it is no longer credited there, and the region is
    // flagged instead.
    const sets = new CrossingSets(tests.length);
    const called = Uint32Array.of(sets.intern([0]), sets.intern([1]));
    const loadedSet = Uint32Array.of(sets.intern([1]), sets.intern([]));
    const pool = sets.pool();
    const strings = ['a.test.ts > one', 'a.test.ts', 'one', 'a.test.ts > two', 'two', 'src/m.ts', 'function', 'total'];
    const encoded = strings.map((value) => Buffer.from(value, 'utf8'));
    const offsets = new Uint32Array(strings.length + 1);
    encoded.forEach((value, at) => { offsets[at + 1] = offsets[at]! + value.length; });
    const bytes = sections({
      'strings.blob': blob(Buffer.concat(encoded), offsets),
      'strings.off': column(offsets),
      'tests.id': column(Uint32Array.of(0, 3)),
      'tests.file': column(Uint32Array.of(1, 1)),
      'tests.name': column(Uint32Array.of(2, 4)),
      'modules.file': column(Uint32Array.of(5)),
      'modules.blocks': column(Uint32Array.of(0, 2)),
      'blocks.kind': column(Uint32Array.of(6, 6)),
      'blocks.name': column(Uint32Array.of(7, 7)),
      'blocks.path': column(Uint32Array.of(7, 7)),
      'blocks.start': column(Uint32Array.of(1, 5)),
      'blocks.end': column(Uint32Array.of(3, 7)),
      'blocks.source': column(Uint8Array.of(1, 1)),
      'blocks.calledSet': column(called),
      'blocks.loadedSet': column(loadedSet),
      'sets.blob': blob(pool.bytes, pool.offsets),
      'sets.off': column(pool.offsets),
    }, 2);

    const index = decodeExecutionIndex(bytes);
    expect(index.tests).toEqual(tests);
    expect(index.modules[0]?.blocks).toEqual([
      { ...shape, startLine: 1, endLine: 3, loaded: true, crossings: [{ test: 0, distance: 0 }] },
      { ...shape, startLine: 5, endLine: 7, crossings: [{ test: 1, distance: 0 }] },
    ]);
  });

  it('keeps the line that reached each region, naming modules in the order it writes them', () => {
    const sets = new CrossingSets(tests.length);
    const both = sets.intern([0, 1]);
    const module = (file: string): SetExecutionModule => ({
      file,
      blocks: [{ ...shape, startLine: 1, endLine: 3 }, { ...shape, startLine: 5, endLine: 7 }],
      called: Uint32Array.of(both, both),
      loaded: Uint8Array.of(0, 0),
    });
    // Handed over by place in `modules`, which the index writes in code-unit order of path.
    const first = new CaseLinesBuilder();
    first.add(0, 0, lineValue(4, false));
    first.add(0, 1, lineValue(6, false));
    first.add(1, 0, lineValue(2, true));
    first.add(1, 1, lineValue(2, true));
    const bytes = encodeSetExecutionIndex({
      tests,
      modules: [module('src/z.ts'), module('src/a.ts')],
      sets: sets.pool(),
      lines: [first.finish(), undefined],
    });

    const columns = openSetColumns(bytes)!;
    const read = linesOf(columns.testLines, 0)!;
    expect([lineAt(read, 1, 0), lineAt(read, 1, 1), lineAt(read, 0, 1)]).toEqual([
      { line: 4, ambient: false }, { line: 6, ambient: false }, { line: 2, ambient: true },
    ]);
    expect(linesOf(columns.testLines, 1)).toBeUndefined();
    const plain = encodeSetExecutionIndex({ tests, modules: [module('src/a.ts')], sets: sets.pool() });
    expect(openSetColumns(plain)!.testLines).toBeUndefined();
  });

  it('refuses a version it did not write', () => {
    const bytes = sections({ 'tests.id': column(Uint32Array.of(0)) }, 9);

    expect(() => decodeExecutionIndex(bytes)).toThrow('unsupported execution index version: 9');
  });

  it('keeps each case\'s duration as its runner reported it, and a case with none without one', () => {
    const timed = [{ ...tests[0]!, duration: 480 }, tests[1]!];
    const bytes = encodeSetExecutionIndex({ tests: timed, modules: [], sets: new CrossingSets(2).pool() });

    expect(decodeExecutionIndex(bytes).tests).toEqual(timed);
  });

  it('keeps the limit each case ran under, and a case with none without one', () => {
    const limited = [{ ...tests[0]!, duration: 480, limit: 500 }, tests[1]!];
    const bytes = encodeSetExecutionIndex({ tests: limited, modules: [], sets: new CrossingSets(2).pool() });

    expect(decodeExecutionIndex(bytes).tests).toEqual(limited);
  });

  it('keeps the region around each region, names none in an index that recorded none, and refuses one that does not come first or does not cover every region', () => {
    const module = (file: string, owner?: Uint32Array): SetExecutionModule => ({
      file,
      blocks: [{ ...shape, startLine: 1, endLine: 9 }, { ...shape, startLine: 2, endLine: 3 }],
      called: Uint32Array.of(0, 0),
      loaded: Uint8Array.of(0, 0),
      ...(owner === undefined ? {} : { owner }),
    });
    const sets = new CrossingSets(tests.length);
    sets.intern([]);
    const index = (...modules: SetExecutionModule[]): Buffer => encodeSetExecutionIndex({ tests, modules, sets: sets.pool() });

    expect(openSetExecutionIndex(index(module('src/m.ts', Uint32Array.of(NO_OWNER, 0)), module('src/n.ts')))!.modules
      .map((held) => held.owner)).toEqual([Uint32Array.of(NO_OWNER, 0), Uint32Array.of(NO_OWNER, NO_OWNER)]);
    expect(openSetExecutionIndex(index(module('src/m.ts')))!.modules[0]!.owner).toBeUndefined();
    expect(() => index(module('src/m.ts', Uint32Array.of(1, NO_OWNER)))).toThrow('src/m.ts names a region around one that does not come before it');
    expect(() => index(module('src/m.ts', Uint32Array.of(NO_OWNER)))).toThrow('journey set columns do not match the region inventory');
  });

  it('refuses a file whose owner column names a region that does not come first, or does not cover every region', () => {
    // Written by hand, as a producer that skips the encoder's check would.
    const strings = ['src/m.ts', 'function', 'total'];
    const encoded = strings.map((value) => Buffer.from(value, 'utf8'));
    const offsets = new Uint32Array(strings.length + 1);
    encoded.forEach((value, at) => { offsets[at + 1] = offsets[at]! + value.length; });
    const sets = new CrossingSets(0);
    const empty = sets.intern([]);
    const pool = sets.pool();
    const owned = (owner: Uint32Array): Uint8Array => sections({
      'strings.blob': blob(Buffer.concat(encoded), offsets),
      'strings.off': column(offsets),
      'tests.id': column(new Uint32Array(0)),
      'tests.file': column(new Uint32Array(0)),
      'tests.name': column(new Uint32Array(0)),
      'modules.file': column(Uint32Array.of(0)),
      'modules.blocks': column(Uint32Array.of(0, 2)),
      'blocks.kind': column(Uint32Array.of(1, 1)),
      'blocks.name': column(Uint32Array.of(2, 2)),
      'blocks.path': column(Uint32Array.of(2, 2)),
      'blocks.start': column(Uint32Array.of(1, 2)),
      'blocks.end': column(Uint32Array.of(9, 3)),
      'blocks.source': column(Uint8Array.of(1, 1)),
      'blocks.calledSet': column(Uint32Array.of(empty, empty)),
      'blocks.loaded': column(Uint8Array.of(0, 0)),
      'blocks.owner': column(owner),
      'sets.blob': blob(pool.bytes, pool.offsets),
      'sets.off': column(pool.offsets),
    }, 3);

    expect(openSetExecutionIndex(owned(Uint32Array.of(NO_OWNER, 0)))!.modules[0]!.owner).toEqual(Uint32Array.of(NO_OWNER, 0));
    expect(() => openSetExecutionIndex(owned(Uint32Array.of(NO_OWNER, 1)))).toThrow('not a variance-authority execution index');
    expect(() => openSetExecutionIndex(owned(Uint32Array.of(NO_OWNER)))).toThrow('not a variance-authority execution index');
  });

  it('refuses a file whose overwritten column does not cover every region, or names a set the pool does not hold', () => {
    // Written by hand, as a producer that skips the encoder's check would.
    const encoded = ['src/m.ts', 'function', 'total'].map((value) => Buffer.from(value, 'utf8'));
    const offsets = new Uint32Array(encoded.length + 1);
    encoded.forEach((value, at) => { offsets[at + 1] = offsets[at]! + value.length; });
    const sets = new CrossingSets(0);
    const empty = sets.intern([]);
    const pool = sets.pool();
    const overwritten = (overwrittenSet: Uint32Array): Uint8Array => sections({
      'strings.blob': blob(Buffer.concat(encoded), offsets),
      'strings.off': column(offsets),
      'tests.id': column(new Uint32Array(0)),
      'tests.file': column(new Uint32Array(0)),
      'tests.name': column(new Uint32Array(0)),
      'modules.file': column(Uint32Array.of(0)),
      'modules.blocks': column(Uint32Array.of(0, 2)),
      'blocks.kind': column(Uint32Array.of(1, 1)),
      'blocks.name': column(Uint32Array.of(2, 2)),
      'blocks.path': column(Uint32Array.of(2, 2)),
      'blocks.start': column(Uint32Array.of(1, 5)),
      'blocks.end': column(Uint32Array.of(3, 7)),
      'blocks.source': column(Uint8Array.of(1, 1)),
      'blocks.calledSet': column(Uint32Array.of(empty, empty)),
      'blocks.loaded': column(Uint8Array.of(0, 0)),
      'blocks.overwrittenSet': column(overwrittenSet),
      'sets.blob': blob(pool.bytes, pool.offsets),
      'sets.off': column(pool.offsets),
    }, 3);

    expect(openSetColumns(overwritten(Uint32Array.of(empty, empty)))?.blockOverwritten).toEqual(Uint32Array.of(empty, empty));
    expect(() => openSetExecutionIndex(overwritten(Uint32Array.of(empty)))).toThrow('not a variance-authority execution index');
    expect(() => openSetExecutionIndex(overwritten(Uint32Array.of(empty, pool.offsets.length)))).toThrow('not a variance-authority execution index');
  });
});
