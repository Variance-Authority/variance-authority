import { describe, expect, it } from 'vitest';
import type { Region } from './story-regions.js';

/** The reader as it ships: built, as `read.test.ts` takes it. */
const { growthOf } = (await import('../../dist/story/growth.js')) as typeof import('./growth.js');
/** `pairs.ts`, by ordinal: one loop inside another, a call that sorts, a function written inside another, and a callback the module hands over. */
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
  { kind: 'function', name: 'on.arg1', path: 'entry', owner: 0, startLine: 52, endLine: 58 },
  { kind: 'loop', name: 'on.arg1', path: 'for#0/body', owner: 10, startLine: 53, endLine: 55 },
];
const [, PAIR, OUTER, INNER, ORDERED, , MAPPED, , EACH, EACH_BODY, ON, ON_BODY] = PAIRS.keys() as unknown as number[];

/** A call as the addon's walk gives it: its function's entry, the note it was handed, and its visits to each region. */
type Call = readonly [entry: number, handed: string, made: readonly (readonly [region: number, visits: number])[]];

/** One test's story, from its calls: each takes one place on the tape, and the walk hands back those a list was handed to. */
const test = (name: string, ...calls: Call[]) => {
  const notes: [number, string][] = [];
  calls.forEach(([, handed], at) => {
    if (handed !== '') notes.push([at + 1, handed]);
  });
  const walk = (opens: Uint32Array) => {
    const read = [...opens].filter((open) => open < calls.length).map((at) => [opens.indexOf(at), calls[at]!] as const);
    const made = read.flatMap(([, [, , made]]) => made);
    let end = 0;
    return {
      open: Uint32Array.from(read, ([open]) => open),
      entryRow: new Uint32Array(read.length),
      entry: Uint32Array.from(read, ([, [entry]]) => entry),
      ends: Uint32Array.from(read, ([, [, , made]]) => (end += made.length)),
      row: new Uint32Array(made.length),
      ordinal: Uint32Array.from(made, ([region]) => region),
      visits: Uint32Array.from(made, ([, visits]) => visits),
    };
  };
  return {
    file: 'src/pairs.test.ts', name, files: ['src/pairs.ts'], regions: [PAIRS], calls: walk,
    story: { rows: [['src/pairs.ts', PAIRS.length]] as [string, number][], notes, lostSome: false },
  };
};
const pairwise = (n: number) => test(`${n} items`, [PAIR!, `handed items=ref1 Array(${n})`, [[OUTER!, n], [INNER!, n * n]]]);

const once = (region: number, visits: number) => [[region, visits]] as const;

describe('the work of a call against the length of the list it was handed', () => {
  it('names the region that outgrew the list, with the two lengths and the tests it was read from', () => {
    expect(growthOf([pairwise(3), pairwise(12), pairwise(6)])).toEqual({
      stories: 3, partial: 0, unresolved: 0, older: 0, clipped: 0, handed: 1, compared: 1,
      grown: [{
        at: 'src/pairs.ts#pairs/for#0/body/for#0/body', file: 'src/pairs.ts', name: 'pairs', startLine: 12, endLine: 16,
        beyond: 144 - 12 * 6,
        less: { list: 'items', length: 6, visits: 36, file: 'src/pairs.test.ts', test: '6 items' },
        more: { list: 'items', length: 12, visits: 144, file: 'src/pairs.test.ts', test: '12 items' },
      }],
    });
  });

  it('lists no region that goes once for each item', () => {
    const calls = (n: number) => test(`${n}`, [ORDERED!, `handed items=ref1 Array(${n})`, once(MAPPED!, n)]);
    expect(growthOf([calls(2), calls(20)])).toMatchObject({ handed: 1, compared: 1, grown: [] });
  });

  it('lists nothing a call did once for each item at most, though a shorter list did it for fewer', () => {
    const each = (n: number, visits: number) => test(`${n}`, [PAIR!, `handed items=ref1 Array(${n})`, once(OUTER!, visits)]);
    expect(growthOf([each(2, 1), each(400, 399)])).toMatchObject({ compared: 1, grown: [] });
    expect(growthOf([each(2, 1), each(4, 9)]).grown).toMatchObject([{ beyond: 5 }]);
  });

  it('keeps the calls of one test apart, and the most visits a length made', () => {
    const each = (n: number, visits: number): Call => [PAIR!, `handed items=ref1 Array(${n})`, once(OUTER!, visits)];
    expect(growthOf([test('one test', each(2, 1), each(2, 2), each(2, 1), each(4, 9))]).grown).toMatchObject([
      { beyond: 5, less: { length: 2, visits: 2 }, more: { length: 4, visits: 9 } },
    ]);
  });

  it('names a region by the function the walk charged its work to', () => {
    const mapped = (n: number) => test(`${n}`, [ORDERED!, `handed items=ref1 Array(${n})`, once(MAPPED!, n * n)]);
    expect(growthOf([mapped(2), mapped(5)]).grown).toMatchObject([{ name: 'ordered/map.arg0', beyond: 15 }]);
    const heard = (n: number) => test(`${n}`, [ON!, `handed rows=ref1 Array(${n})`, once(ON_BODY!, n * n)]);
    expect(growthOf([heard(2), heard(5)]).grown).toMatchObject([{ name: 'on.arg1', beyond: 15 }]);
  });

  it('does not use a direct observation as a zero for work charged from a callback', () => {
    const short = test('4 items');
    const recorded = [{ entry: ORDERED!, name: 'items', length: 4, regions: [] }];
    const long = test('32 items', [ORDERED!, 'handed items=ref1 Array(32)', once(MAPPED!, 96)]);
    expect(growthOf([{ ...short, story: { ...short.story, arrayGrowth: recorded } }, long]).grown).toEqual([]);
  });

  it('uses the recorded direct visits at a taped length and skips unresolvable observations', () => {
    const at = (length: number) => {
      const reading = test(`${length} items`, [PAIR!, `handed items=ref1 Array(${length})`, once(INNER!, 100)]);
      const missing = PAIRS.length;
      const arrayGrowth = [
        { entry: PAIR!, name: 'items', length, regions: [[INNER!, length ** 2], [missing, 1000]] },
        { entry: missing, name: 'items', length, regions: once(INNER!, 1000) },
        { entry: PAIR!, name: 'items', length: 0, regions: once(INNER!, 1000) },
      ] as const;
      return { ...reading, story: { ...reading.story, arrayGrowth } };
    };

    expect(growthOf([at(2), at(8)])).toMatchObject({
      handed: 1,
      grown: [{ name: 'pairs', beyond: 48, less: { visits: 4 }, more: { visits: 64 } }],
    });
  });

  it('counts a function handed lists of one length, and compares nothing for it', () => {
    expect(growthOf([pairwise(3), test('again', [PAIR!, 'handed items=ref4 Array(3)', once(OUTER!, 90)])])).toMatchObject({ handed: 1, compared: 0, grown: [] });
    expect(growthOf([test('none', [PAIR!, 'handed items=ref4 Map', once(OUTER!, 90)], [PAIR!, "handed said='Array(9)'", []])])).toMatchObject({ handed: 0, compared: 0 });
  });

  it('takes the longest list a call was handed', () => {
    const two = (n: number) => test(`${n}`, [PAIR!, `handed a=ref1 Array(1), a.rows=ref2 Array(${n})`, once(OUTER!, n)]);
    expect(growthOf([two(2), two(4)])).toMatchObject({ compared: 1, grown: [] });
  });

  it('counts a story with recording loss or incomplete array observations once', () => {
    const lost = pairwise(3);
    const incomplete = pairwise(4);
    const both = pairwise(6);
    expect(growthOf([
      { ...lost, story: { ...lost.story, lostSome: true, growthPartial: false } },
      { ...incomplete, story: { ...incomplete.story, growthPartial: true } },
      { ...both, story: { ...both.story, lostSome: true, growthPartial: true } },
      pairwise(12),
    ])).toMatchObject({ stories: 4, partial: 3 });
  });

  it('holds a longer list against no visits where a shorter one never went into the code', () => {
    const none = test('two items', [PAIR!, 'handed items=ref1 Array(2)', []]);
    expect(growthOf([none, pairwise(12)]).grown).toMatchObject([{ beyond: 144 - 12, less: { length: 2, visits: 0, test: 'two items' }, more: { visits: 144 } }]);
  });

  it('reads no length out of a string, and names the parameter that was the longest list', () => {
    const said = (n: number) => test(`${n}`, [PAIR!, `handed said='see x=ref1 Array(${n}) here'`, once(OUTER!, n * n)]);
    expect(growthOf([said(2), said(9)])).toMatchObject({ handed: 0, grown: [] });
    const two = (n: number) => test(`${n}`, [PAIR!, `handed few=ref1 Array(1), many=ref2 Array(${n})`, once(OUTER!, n * n)]);
    expect(growthOf([two(2), two(9)]).grown).toMatchObject([{ less: { list: 'many', length: 2 }, more: { list: 'many', length: 9 } }]);
  });

  it('compares calls at the newest text of a file alone, and counts the files an older one was left out of', () => {
    const at = (digest: string, written: number, n: number, visits: number) => {
      const one = test(`${n}`, [PAIR!, `handed items=ref1 Array(${n})`, once(OUTER!, visits)]);
      return { ...one, written, story: { ...one.story, rows: [[`src/pairs.ts@${digest}`, PAIRS.length]] as [string, number][] } };
    };
    expect(growthOf([at('aa', 1, 12, 144), at('bb', 2, 6, 6)])).toMatchObject({ older: 1, handed: 1, compared: 0, grown: [] });
    expect(growthOf([at('bb', 2, 6, 6), at('aa', 1, 12, 144), at('aa', 1, 3, 9)])).toMatchObject({ older: 1, handed: 1, compared: 0, grown: [] });
    expect(growthOf([at('bb', 1, 12, 144), at('bb', 2, 6, 36)])).toMatchObject({ older: 0, grown: [{ beyond: 72 }] });
  });

  it('counts the files the record holds no functions for', () => {
    const unheld = (n: number) => ({ ...pairwise(n), regions: [undefined], calls: () => test('', []).calls(new Uint32Array()) });
    expect(growthOf([unheld(3), unheld(12)])).toMatchObject({ unresolved: 1, handed: 0, grown: [] });
  });

  it('reads no call whose note was cut, since the longest list may be past the cut, and counts it', () => {
    const cut = (n: number) => test(`${n}`, [PAIR!, `handed first=ref1 Array(${n}), title='a long na…`, once(OUTER!, n * n)]);
    expect(growthOf([cut(3), cut(12)])).toMatchObject({ clipped: 2, handed: 0, grown: [] });
  });

  it('calls a file changed where only its newest text is in the record, as a test recorded again leaves it', () => {
    const at = (digest: string, written: number, held: boolean) => {
      const one = test(digest, [PAIR!, 'handed items=ref1 Array(3)', once(OUTER!, 3)]);
      const unheld = held ? {} : { regions: [undefined], calls: () => test('', []).calls(new Uint32Array()) };
      return { ...one, written, ...unheld, story: { ...one.story, rows: [[`src/pairs.ts@${digest}`, PAIRS.length]] as [string, number][] } };
    };
    expect(growthOf([at('bb', 2, true), at('aa', 1, false)])).toMatchObject({ older: 1, unresolved: 0, handed: 1 });
    expect(growthOf([at('aa', 1, true), at('bb', 2, false)])).toMatchObject({ older: 1, unresolved: 1, handed: 0 });
  });

  it('puts the function furthest beyond its list first', () => {
    const both = (n: number, more: number) => test(`${n}`, [PAIR!, `handed items=ref1 Array(${n})`, once(OUTER!, n + more)], [EACH!, `handed items=ref2 Array(${n})`, once(EACH_BODY!, n * n)]);
    expect(growthOf([both(1, 0), both(10, 7)]).grown.map(({ name, beyond }) => [name, beyond])).toEqual([['make/each', 90], ['pairs', 7]]);
  });

  it('counts no call as cut for a line the code printed that was', () => {
    const one = test('3', [PAIR!, 'handed items=ref1 Array(3)', once(OUTER!, 3)]);
    expect(growthOf([{ ...one, story: { ...one.story, notes: [...one.story.notes, [1, 'console.log a long li…']] } }])).toMatchObject({ clipped: 0, handed: 1 });
  });
});
