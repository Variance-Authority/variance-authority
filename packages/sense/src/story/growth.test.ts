import { describe, expect, it } from 'vitest';
import type { Region } from './story-regions.js';

/** The reader as it ships: built, as `read.test.ts` takes it. */
const { growthOf } = (await import('../../dist/story/growth.js')) as typeof import('./growth.js');
const { EVALUATING } = (await import('../../dist/story/format.cjs')).default as typeof import('./format.cjs');

/** `pairs.ts`, by ordinal: one loop inside another, a call that sorts, and a function written inside another. */
const PAIRS: Region[] = [
  { kind: 'module', name: '', path: 'module', startLine: 1, endLine: 60 },
  { kind: 'function', name: 'pairs', path: 'entry', owner: 0, startLine: 10, endLine: 20 },
  { kind: 'loop', name: 'pairs', path: 'for#0/body', owner: 1, startLine: 11, endLine: 18 },
  { kind: 'loop', name: 'pairs', path: 'for#0/body/for#0/body', owner: 2, startLine: 12, endLine: 16 },
  { kind: 'function', name: 'ordered', path: 'entry', owner: 0, startLine: 30, endLine: 34 },
  { kind: 'function', name: 'ordered/sort.arg0', path: 'entry', owner: 4, startLine: 31, endLine: 31 },
  { kind: 'function', name: 'ordered/map.arg0', path: 'entry', owner: 4, startLine: 32, endLine: 32 },
  { kind: 'function', name: 'make', path: 'entry', owner: 0, startLine: 40, endLine: 50 },
  { kind: 'function', name: 'make/each', path: 'entry', owner: 7, startLine: 41, endLine: 49 },
  { kind: 'loop', name: 'make/each', path: 'for#0/body', owner: 8, startLine: 42, endLine: 44 },
];
const [, PAIR, OUTER, INNER, ORDERED, SORTED, MAPPED, MAKE, EACH, EACH_BODY] = PAIRS.keys() as unknown as number[];

/** One test's tape, from its calls: the function, the note it was handed, and the visits it made. */
const test = (name: string, ...calls: (readonly [number, string, readonly number[]])[]) => {
  const visits: number[] = [];
  const notes: [number, string][] = [];
  for (const [entry, handed, made] of calls) {
    visits.push(entry);
    if (handed !== '') notes.push([visits.length, handed]);
    visits.push(...made);
  }
  return {
    file: 'src/pairs.test.ts', name, files: ['src/pairs.ts'], regions: [PAIRS],
    story: { rows: [['src/pairs.ts', PAIRS.length]] as [string, number][], visits: Int32Array.from(visits), notes, untaped: 0, unnoted: 0 },
  };
};
const times = (region: number, count: number) => Array.from<number>({ length: count }).fill(region);
const pairwise = (n: number) => test(`${n} items`, [PAIR!, `handed items=ref1 Array(${n})`, Array.from({ length: n }, () => [OUTER!, ...times(INNER!, n)]).flat()]);

describe('the work of a call against the length of the list it was handed', () => {
  it('names the region that outgrew the list, with the two lengths and the tests it was read from', () => {
    expect(growthOf([pairwise(3), pairwise(12), pairwise(6)])).toEqual({
      stories: 3, partial: 0, handed: 1, compared: 1,
      grown: [{
        at: 'src/pairs.ts#pairs/for#0/body/for#0/body', file: 'src/pairs.ts', name: 'pairs', startLine: 12, endLine: 16,
        beyond: 144 - 12 * 6,
        less: { length: 6, visits: 36, file: 'src/pairs.test.ts', test: '6 items' },
        more: { length: 12, visits: 144, file: 'src/pairs.test.ts', test: '12 items' },
      }],
    });
  });

  it('lists no loop that goes once for each item, and no comparator a sort runs', () => {
    const calls = (n: number) => test(`${n}`, [ORDERED!, `handed items=ref1 Array(${n})`, [...times(SORTED!, n * n), ...times(MAPPED!, n)]]);
    expect(growthOf([calls(2), calls(20)])).toMatchObject({ handed: 1, compared: 1, grown: [] });
  });

  it('lists nothing a call did once for each item at most, though a shorter list did it for fewer', () => {
    const each = (n: number, visits: number) => test(`${n}`, [PAIR!, `handed items=ref1 Array(${n})`, times(OUTER!, visits)]);
    expect(growthOf([each(2, 1), each(400, 399)])).toMatchObject({ compared: 1, grown: [] });
    expect(growthOf([each(2, 1), each(4, 9)]).grown).toMatchObject([{ beyond: 5 }]);
  });

  it('keeps the calls of one test apart, and the most visits a length made', () => {
    const each = (n: number, visits: number): [number, string, number[]] => [PAIR!, `handed items=ref1 Array(${n})`, times(OUTER!, visits)];
    expect(growthOf([test('one test', each(2, 1), each(2, 2), each(2, 1), each(4, 9))]).grown).toMatchObject([
      { beyond: 5, less: { length: 2, visits: 2 }, more: { length: 4, visits: 9 } },
    ]);
  });

  it('charges a function written inside another to its own call, and a callback to the function it is written in', () => {
    const each = (n: number, visits: number) => test(`${n}`, [MAKE!, 'handed all=ref1 Array(1)', []], [EACH!, `handed items=ref2 Array(${n})`, times(EACH_BODY!, visits)]);
    expect(growthOf([each(2, 2), each(5, 25)]).grown).toMatchObject([{ name: 'make/each', beyond: 20 }]);
    const mapped = (n: number) => test(`${n}`, [ORDERED!, `handed items=ref1 Array(${n})`, times(MAPPED!, n * n)]);
    expect(growthOf([mapped(2), mapped(5)]).grown).toMatchObject([{ name: 'ordered/map.arg0', beyond: 15 }]);
  });

  it('counts a function handed lists of one length, and compares nothing for it', () => {
    expect(growthOf([pairwise(3), test('again', [PAIR!, 'handed items=ref4 Array(3)', times(OUTER!, 90)])])).toMatchObject({ handed: 1, compared: 0, grown: [] });
    expect(growthOf([test('none', [PAIR!, 'handed items=ref4 Map', times(OUTER!, 90)], [PAIR!, "handed said='Array(9)'", []])])).toMatchObject({ handed: 0, compared: 0 });
  });

  it('takes the longest list a call was handed, and leaves out what ran while a module was loading', () => {
    const two = (n: number, more: number) => test(`${n}`, [PAIR!, `handed a=ref1 Array(1), a.rows=ref2 Array(${n})`, [...times(OUTER!, n), ...times(OUTER! | EVALUATING, more)]]);
    expect(growthOf([two(2, 0), two(4, 50)])).toMatchObject({ compared: 1, grown: [] });
  });

  it('counts the stories that hold part of their test', () => {
    const cut = pairwise(3);
    expect(growthOf([{ ...cut, story: { ...cut.story, untaped: 4 } }, pairwise(4)])).toMatchObject({ stories: 2, partial: 1 });
  });
});
