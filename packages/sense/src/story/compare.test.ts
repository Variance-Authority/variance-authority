import { describe, expect, it } from 'vitest';
import type { Loaded } from './compare.js';
import type { Region } from './read.js';

/**
 * The comparison as it ships: built, because the story format it reads
 * `require`s its neighbours by the names the build gives them.
 */
const { compareLoaded } = (await import('../../dist/story/compare.js')) as typeof import('./compare.js');

const ROOT = '/checkout';

/** `cart.ts`: a function holding a loop with an `if` in it, and a helper. */
const CART: Region[] = [
  { kind: 'module', name: '', path: 'module', startLine: 1, endLine: 40 },
  { kind: 'function', name: 'removeItem', path: 'entry', startLine: 12, endLine: 30 },
  { kind: 'loop', name: 'removeItem', path: 'for#0/body', startLine: 18, endLine: 20 },
  { kind: 'branch', name: 'removeItem', path: 'for#0/body/if#0/then', startLine: 19, endLine: 19 },
  { kind: 'function', name: 'price', path: 'entry', startLine: 32, endLine: 36 },
];

/** One reading over `cart.ts` (0–4) and `format.ts` (5–6, no regions held), from ordinals and what was said after how many visits. */
function reading(visits: number[], said: [number, string][] = [], stopped = false, before: number[] = [], name = 'cart > removes the last item'): Loaded {
  return {
    story: {
      file: '/checkout/src/cart.test.ts',
      name,
      rows: [['src/cart.ts', 5], ['src/format.ts', 2]],
      before: Int32Array.from(before),
      visits: Int32Array.from(visits),
      untaped: 0,
      interleaved: 0,
      notes: said,
      beforeNotes: [],
      lines: [],
      beforeLines: [],
      unnoted: 0,
      stopped,
    },
    files: ['src/cart.ts', 'src/format.ts'],
    regions: [CART, undefined],
  };
}

/** {@link reading} of a case that ran in pages: test lines and the realm parts the page story says. */
function paged(visits: number[], lines: [number, number, number][], parts: [number, number, number, number][], said: [number, string][] = []): Loaded {
  const read = reading(visits, said);
  return { ...read, story: { ...read.story, lines, parts } };
}

const passed = (...readings: Loaded[]) => ({ name: 'passed', readings });
const threw = (...readings: Loaded[]) => ({ name: 'threw', readings });

describe('two sides of a case', () => {
  it('are the same case when they differ only in when each step ran', () => {
    const at = (...stamps: number[]): Loaded => {
      const read = reading([1, 2, 3, 4]);
      return { ...read, story: { ...read.story, stamps: Float64Array.from(stamps), end: stamps.at(-1)! + 1 } };
    };
    expect(compareLoaded(ROOT, [passed(at(1, 2, 3, 4)), threw(at(1, 50, 900, 901))])).toMatchObject({ only: [], orders: [] });
  });

  it('are told apart by an arm one side took on every reading and the other on none', () => {
    const comparison = compareLoaded(ROOT, [
      passed(reading([1, 2, 3, 4]), reading([1, 2, 3, 2, 4])),
      threw(reading([1, 2, 4], [], true), reading([1, 2, 2, 4], [], true)),
    ]);

    expect(comparison).toMatchObject({
      file: 'src/cart.test.ts',
      name: 'cart > removes the last item',
      sides: [{ name: 'passed', readings: 2, stopped: 0 }, { name: 'threw', readings: 2, stopped: 2 }],
      single: false,
    });
    expect(comparison.only).toEqual([{
      sides: ['passed'],
      places: [{
        place: { file: 'src/cart.ts', name: 'removeItem', kind: 'function', at: 'src/cart.ts#removeItem/entry', startLine: 12, endLine: 30 },
        path: 'for#0/body/if#0/then',
        at: 'src/cart.ts#removeItem/for#0/body/if#0/then',
        startLine: 19,
        endLine: 19,
        constructLine: 19,
      }],
      said: [],
    }]);
  });

  it('keep an order both sides hold every time, reversed between them, and count the order that moves within a side', () => {
    // `format.ts` finishes at another point on every run, so every order it is
    // in moves within a side; removeItem before price is the only order each
    // side holds, and they hold it the opposite way.
    const comparison = compareLoaded(ROOT, [
      passed(reading([5, 1, 4]), reading([1, 5, 4])),
      threw(reading([4, 1, 5], [], true), reading([5, 4, 1], [], true)),
    ]);

    expect(comparison.orders).toEqual([{
      pair: [{ place: expect.objectContaining({ name: 'removeItem' }) }, { place: expect.objectContaining({ name: 'price' }) }],
      before: ['passed'],
      after: ['threw'],
    }]);
    expect(comparison.unsteady.order).toBe(2);
    expect(comparison.only).toEqual([]);
  });

  it('are told apart by a line one side said every time, and not by one whose text changes every run', () => {
    const comparison = compareLoaded(ROOT, [
      passed(reading([1, 4], [[1, 'console.log stock 1'], [2, 'console.log at 1001']]), reading([1, 4], [[1, 'console.log stock 1'], [2, 'console.log at 1002']])),
      threw(reading([1, 4], [[1, 'console.log stock 0'], [2, 'console.log at 1003']], true), reading([1, 4], [[1, 'console.log stock 0']], true)),
    ]);

    expect(comparison.only.map((only) => [only.sides, only.said])).toEqual([[['passed'], ['console.log stock 1']], [['threw'], ['console.log stock 0']]]);
    expect(comparison.unsteady.said).toBe(3);
  });

  it('are told apart by what a line did to the page, counts and all', () => {
    const comparison = compareLoaded(ROOT, [
      passed(reading([1, 4], [[1, 'page +2 −0 nodes, 1 attribute, 0 text']]), reading([1, 4], [[1, 'page +2 −0 nodes, 1 attribute, 0 text']])),
      threw(reading([1, 4], [[1, 'page +1 −0 nodes, 0 attributes, 0 text']], true), reading([1, 4], [], true)),
    ]);

    expect(comparison.only.map((only) => [only.sides, only.said])).toEqual([[['passed'], ['page +2 −0 nodes, 1 attribute, 0 text']]]);
    expect(comparison.unsteady.said).toBe(1);
  });

  it('are told apart by a change to the page that lands a commit later, and not by one every run shares', () => {
    const main = 'dom + main in App at commit 1';
    const toast = (commit: number): [number, string] => [1, `dom + div role="status" "Saved" in Toast at commit ${commit}`];
    const comparison = compareLoaded(ROOT, [
      passed(reading([1, 4], [[1, main], toast(2)]), reading([1, 4], [[1, main], toast(2)])),
      threw(reading([1, 4], [[1, main], toast(3)], true), reading([1, 4], [[1, main], toast(3)], true)),
    ]);

    expect(comparison.only.map((only) => [only.sides, only.said])).toEqual([
      [['passed'], ['dom + div role="status" "Saved" in Toast at commit 2']],
      [['threw'], ['dom + div role="status" "Saved" in Toast at commit 3']],
    ]);
  });

  it('are not told apart by what the browser painted, held or moved, nor by where it said so', () => {
    const comparison = compareLoaded(ROOT, [
      passed(reading([1, 4], [[0, 'first paint'], [1, 'largest paint: img.hero']]), reading([1, 4], [[2, 'first paint'], [2, 'held a frame (61 ms)']])),
      threw(reading([1, 4], [[1, 'layout moved 0.12']], true), reading([1, 4], [[1, 'largest paint: h1'], [2, 'layout moved <0.01']], true)),
    ]);

    expect({ only: comparison.only, orders: comparison.orders, unsteady: comparison.unsteady }).toEqual({
      only: [],
      orders: [],
      unsteady: expect.objectContaining({ said: 0, order: 0 }),
    });
  });

  it('list the lines one side said every time in the order it said them, not by their text', () => {
    const lines: [number, string][] = [[1, 'console.log zeta'], [1, 'console.log beta'], [2, 'console.log alpha']];
    const comparison = compareLoaded(ROOT, [passed(reading([1, 4]), reading([1, 4])), threw(reading([1, 4], lines, true), reading([1, 4], lines, true))]);

    expect(comparison.only.map((only) => only.said)).toEqual([['console.log zeta', 'console.log beta', 'console.log alpha']]);
  });

  it('are told apart by what a function was handed, and not by the number its run gave an object', () => {
    const comparison = compareLoaded(ROOT, [
      passed(reading([1, 4], [[1, 'handed cart=ref2 Object, tax=0']]), reading([1, 4], [[1, 'handed cart=ref3 Object, tax=0']])),
      threw(reading([1, 4], [[1, 'handed cart=ref2 Object, tax=2']], true), reading([1, 4], [[1, 'handed cart=ref5 Object, tax=2']], true)),
    ]);

    expect(comparison.only.map((only) => [only.sides, only.said])).toEqual([
      [['passed'], ['handed cart=ref Object, tax=0']],
      [['threw'], ['handed cart=ref Object, tax=2']],
    ]);
    expect(comparison.unsteady.said).toBe(0);
  });

  it('leave out the number of a ref a handed line was cut at, one held under a name past ASCII, or one a call returned', () => {
    const comparison = compareLoaded(ROOT, [
      passed(reading([1, 4], [[1, 'handed cart=ref12…']]), reading([1, 4], [[1, 'handed cart=ref3…']])),
      threw(reading([1, 4], [[1, 'holds é=ref1 Object'], [1, 'returned parts=ref2 Array(2)']], true), reading([1, 4], [[1, 'holds é=ref4 Object'], [1, 'returned parts=ref6 Array(2)']], true)),
    ]);

    expect(comparison.only.map((only) => only.said)).toEqual([['handed cart=ref…'], ['holds é=ref Object', 'returned parts=ref Array(2)']]);
    expect(comparison.unsteady.said).toBe(0);
  });

  it('leave out which instance and render a component was handed its values in', () => {
    const comparison = compareLoaded(ROOT, [
      passed(reading([1, 4], [[1, 'handed #2.1 cart=ref2 Object']]), reading([1, 4], [[1, 'handed #7.3 cart=ref3 Object']])),
      threw(reading([1, 4], [], true), reading([1, 4], [], true)),
    ]);

    expect(comparison.only.map((only) => only.said)).toEqual([['handed cart=ref Object']]);
    expect(comparison.unsteady.said).toBe(0);
  });

  it('put a line said in order with the places around it', () => {
    const comparison = compareLoaded(ROOT, [
      passed(reading([1, 4], [[1, 'eyes click on button "Save"']]), reading([1, 4], [[1, 'eyes click on button "Save"']])),
      threw(reading([1, 4], [[2, 'eyes click on button "Save"']]), reading([1, 4], [[2, 'eyes click on button "Save"']])),
    ]);

    expect(comparison.orders.map((order) => order.pair)).toEqual([[{ said: 'eyes click on button "Save"' }, { place: expect.objectContaining({ name: 'price' }) }]]);
  });

  it('name an arm of an `if` by the line its `then` starts on, the `else` an absent one is given as well', () => {
    // The walk gives an `if` with no `else` one anyway, on the line the `if` ends.
    const regions: Region[] = [
      { kind: 'function', name: 'checkout', path: 'entry', startLine: 10, endLine: 16 },
      { kind: 'branch', name: 'checkout', path: 'if#0/then', startLine: 13, endLine: 15 },
      { kind: 'branch', name: 'checkout', path: 'if#0/else', startLine: 15, endLine: 15 },
    ];
    const checkout = (visits: number[], stopped: boolean): Loaded => ({
      story: { ...reading([], [], stopped).story, rows: [['src/checkout.ts', 3]], visits: Int32Array.from(visits) },
      files: ['src/checkout.ts'],
      regions: [regions],
    });
    const comparison = compareLoaded(ROOT, [passed(checkout([0, 2], false), checkout([0, 2], false)), threw(checkout([0, 1], true), checkout([0, 1], true))]);

    const place = { file: 'src/checkout.ts', name: 'checkout', kind: 'function', at: 'src/checkout.ts#checkout/entry', startLine: 10, endLine: 16 };
    expect(comparison.only.map((only) => only.places)).toEqual([
      [{ place, path: 'if#0/else', at: 'src/checkout.ts#checkout/if#0/else', startLine: 15, endLine: 15, constructLine: 13 }],
      [{ place, path: 'if#0/then', at: 'src/checkout.ts#checkout/if#0/then', startLine: 13, endLine: 15, constructLine: 13 }],
    ]);
  });

  it('name the arm of a second declaration of one name by the line its own `then` starts on', () => {
    const regions: Region[] = [
      { kind: 'function', name: 'handle', path: 'entry', startLine: 1, endLine: 5 },
      { kind: 'branch', name: 'handle', path: 'if#0/then', startLine: 2, endLine: 3 },
      { kind: 'function', name: 'handle', path: 'entry', startLine: 7, endLine: 11 },
      { kind: 'branch', name: 'handle', path: 'if#0/then', startLine: 9, endLine: 9 },
      { kind: 'branch', name: 'handle', path: 'if#0/else', startLine: 10, endLine: 10 },
    ];
    const route = (visits: number[], stopped: boolean): Loaded => ({
      story: { ...reading([], [], stopped).story, rows: [['src/route.ts', 5]], visits: Int32Array.from(visits) },
      files: ['src/route.ts'],
      regions: [regions],
    });
    const comparison = compareLoaded(ROOT, [passed(route([2, 3], false), route([2, 3], false)), threw(route([2, 4], true), route([2, 4], true))]);

    expect(comparison.only.flatMap((only) => only.places.map(({ at, constructLine }) => ({ at, constructLine })))).toEqual([
      { at: 'src/route.ts#handle~2/if#0/then', constructLine: 9 },
      { at: 'src/route.ts#handle~2/if#0/else', constructLine: 9 },
    ]);
  });

  it('name an arm of an `if` at the top level by the line its `then` starts on', () => {
    const regions: Region[] = [
      { kind: 'module', name: '', path: 'module', startLine: 1, endLine: 9 },
      { kind: 'branch', name: '', path: 'if#0/then', startLine: 3, endLine: 4 },
      { kind: 'branch', name: '', path: 'if#0/else', startLine: 5, endLine: 6 },
    ];
    const boot = (visits: number[], stopped: boolean): Loaded => ({
      story: { ...reading([], [], stopped).story, rows: [['src/boot.ts', 3]], visits: Int32Array.from(visits) },
      files: ['src/boot.ts'],
      regions: [regions],
    });
    const comparison = compareLoaded(ROOT, [passed(boot([0, 1], false), boot([0, 1], false)), threw(boot([0, 2], true), boot([0, 2], true))]);

    expect(comparison.only.flatMap((only) => only.places.map(({ at, constructLine }) => ({ at, constructLine })))).toEqual([
      { at: 'src/boot.ts#if#0/then', constructLine: 3 },
      { at: 'src/boot.ts#if#0/else', constructLine: 3 },
    ]);
  });

  it('meet one region across two texts of its file, as a reading from before an edit meets one after it', () => {
    // The edit added a helper above `removeItem`: every ordinal after it moved,
    // and the module holds a region more, but the arm each side took is the
    // same arm.
    const edited: Region[] = [
      CART[0]!,
      { kind: 'function', name: 'round', path: 'entry', startLine: 2, endLine: 4 },
      ...CART.slice(1).map((region) => ({ ...region, startLine: region.startLine! + 4, endLine: region.endLine! + 4 })),
    ];
    const after = (visits: number[], stopped: boolean): Loaded => ({
      story: { ...reading([], [], stopped).story, rows: [['src/cart.ts@1f', 6], ['src/format.ts', 2]], visits: Int32Array.from(visits) },
      files: ['src/cart.ts', 'src/format.ts'],
      regions: [edited, undefined],
    });
    const comparison = compareLoaded(ROOT, [
      passed(reading([1, 2, 3, 4]), reading([1, 2, 3, 4])),
      threw(after([2, 3, 4, 5], true), after([2, 3, 4, 5], true)),
    ]);
    expect(comparison.only).toEqual([]);
    expect(comparison.orders).toEqual([]);
    expect(comparison.leftOut).toEqual([]);
  });

  it('list no region of a file whose text before an edit the record cannot name, and name the file', () => {
    // The record holds `cart.ts` at the text after the edit only: the readings
    // before it ran a text whose regions nobody can name, so nothing says which
    // of them is `removeItem`, and none of them is a difference.
    const before = (visits: number[]): Loaded => ({
      story: { ...reading([]).story, rows: [['src/cart.ts@0a', 5], ['src/format.ts', 2]], visits: Int32Array.from(visits) },
      files: ['src/cart.ts', 'src/format.ts'],
      regions: [undefined, undefined],
    });
    const comparison = compareLoaded(ROOT, [
      passed(before([1, 2, 3, 4, 5]), before([1, 2, 3, 4, 5])),
      threw(reading([1, 2, 3, 4, 6], [], true), reading([1, 2, 3, 4, 6], [], true)),
    ]);
    expect(comparison.only).toEqual([{ sides: ['passed'], places: [expect.objectContaining({ place: expect.objectContaining({ file: 'src/format.ts' }), path: 'region 0' })], said: [] }, { sides: ['threw'], places: [expect.objectContaining({ place: expect.objectContaining({ file: 'src/format.ts' }), path: 'region 1' })], said: [] }]);
    expect(comparison.orders).toEqual([]);
    expect(comparison.leftOut).toEqual(['src/cart.ts']);
  });

  it('list no region of a file every reading ran at two texts of, one the record cannot name', () => {
    // Both sides loaded `cart.ts` before the edit and after it: one entered a
    // function in the text before, the other its counterpart in the text after.
    const both = (visits: number[], stopped = false): Loaded => {
      const read = reading([], [], stopped);
      return { ...read, story: { ...read.story, rows: [['src/cart.ts@0a', 5], ['src/cart.ts@1f', 5]], visits: Int32Array.from(visits) }, files: ['src/cart.ts', 'src/cart.ts'], regions: [undefined, CART] };
    };
    const comparison = compareLoaded(ROOT, [passed(both([0, 1, 5]), both([0, 1, 5])), threw(both([0, 5, 6], true), both([0, 5, 6], true))]);

    expect(comparison.only).toEqual([]);
    expect(comparison.leftOut).toEqual(['src/cart.ts']);
  });

  it('list no guard\'s value named by its place in a left-out file, and still one in a file it keeps', () => {
    // Only the text after the edit has a guard in `cart.ts`: its value is named
    // by a line and column the text before has no counterpart for.
    const both = (visits: number[], said: [number, string][], stopped = false): Loaded => {
      const read = reading([], said, stopped);
      return {
        ...read,
        story: { ...read.story, rows: [['src/cart.ts@0a', 5], ['src/cart.ts@1f', 5], ['src/format.ts', 2]], visits: Int32Array.from(visits) },
        files: ['src/cart.ts', 'src/cart.ts', 'src/format.ts'],
        regions: [undefined, CART, undefined],
      };
    };
    const after = (): Loaded => both([0, 6, 10], [[2, 'returned base@4:9=1'], [3, 'returned size@2:3=2']], true);
    const comparison = compareLoaded(ROOT, [passed(both([0, 6, 10], []), both([0, 6, 10], [])), threw(after(), after())]);

    expect(comparison.only).toEqual([{ sides: ['threw'], places: [], said: ['returned size@2:3=2'] }]);
    expect(comparison.leftOut).toEqual(['src/cart.ts']);
  });

  it('order no moment of a left-out file, its loading included', () => {
    // Each side loaded `cart.ts` at its own text, one the record cannot name,
    // and said the same line before it on one side and after it on the other.
    const EVALUATING = -2147483648;
    const at = (text: string, said: [number, string][], stopped = false): Loaded => {
      const read = reading([EVALUATING | 1], said, stopped);
      return { ...read, story: { ...read.story, rows: [[`src/cart.ts@${text}`, 5], ['src/format.ts', 2]] }, regions: [text === '0a' ? undefined : CART, undefined] };
    };
    const comparison = compareLoaded(ROOT, [
      passed(at('0a', [[1, 'ready']]), at('0a', [[1, 'ready']])),
      threw(at('1f', [[0, 'ready']], true), at('1f', [[0, 'ready']], true)),
    ]);

    expect(comparison.leftOut).toEqual(['src/cart.ts']);
    expect(comparison.orders).toEqual([]);
  });

  it('leave out no file when every reading ran one text of it', () => {
    expect(compareLoaded(ROOT, [passed(reading([1, 4])), threw(reading([4, 1], [], true))]).leftOut).toEqual([]);
  });

  it('leave out no file when one reading probed a text another only marked as loaded, or ran it at two texts the record names', () => {
    const as = (ids: string[], stopped = false): Loaded => {
      const read = reading([], [], stopped);
      return {
        story: { ...read.story, rows: ids.map((id) => [id, 5] as [string, number]), visits: Int32Array.from(ids.map((_, row) => row * 5 + 1)) },
        files: ids.map(() => 'src/cart.ts'),
        regions: ids.map(() => CART),
      };
    };
    expect(compareLoaded(ROOT, [passed(as(['src/cart.ts@0a']), as(['src/cart.ts@0a'])), threw(as(['src/cart.ts@~0a'], true), as(['src/cart.ts@~0a'], true))]).leftOut).toEqual([]);
    expect(compareLoaded(ROOT, [passed(as(['src/cart.ts@0a', 'src/cart.ts@1f']), as(['src/cart.ts@1f', 'src/cart.ts@0a'])), threw(as(['src/cart.ts@0a', 'src/cart.ts@1f'], true), as(['src/cart.ts@0a', 'src/cart.ts@1f'], true))]).leftOut).toEqual([]);
  });

  it('say so when a side has one reading, since one run cannot be told apart from a run that went another way', () => {
    const comparison = compareLoaded(ROOT, [passed(reading([1, 4])), threw(reading([4, 1], [], true))]);
    expect(comparison.single).toBe(true);
    expect(comparison.orders).toHaveLength(1);
  });
});

describe('three sides of a case', () => {
  const side = (name: string, ...readings: Loaded[]) => ({ name, readings });

  it('group what separates them by the sides that hold it on every reading, and count what one side holds only sometimes', () => {
    const comparison = compareLoaded(ROOT, [
      side('flag on', reading([1, 2, 3, 4]), reading([1, 2, 3, 2, 4])),
      side('flag off', reading([1, 2, 4], [[1, 'console.log retry']]), reading([1, 2, 4])),
      side('as mike', reading([4, 1, 2, 3], [[0, 'console.log mike']]), reading([4, 1, 2, 3], [[0, 'console.log mike']])),
    ]);

    expect(comparison.sides.map((summary) => summary.name)).toEqual(['flag on', 'flag off', 'as mike']);
    expect(comparison.only).toEqual([
      { sides: ['flag on', 'as mike'], places: [expect.objectContaining({ path: 'for#0/body/if#0/then' })], said: [] },
      { sides: ['as mike'], places: [], said: ['console.log mike'] },
    ]);
    expect(comparison.orders).toEqual([{
      pair: [{ place: expect.objectContaining({ name: 'removeItem' }) }, { place: expect.objectContaining({ name: 'price' }) }],
      before: ['flag on', 'flag off'],
      after: ['as mike'],
    }]);
    expect(comparison.unsteady.said).toBe(1);
  });
});

describe('sides that are different cases', () => {
  const side = (name: string, before: number[]) => ({ name, readings: [reading([1, 2], [], false, before, name), reading([1, 2], [], false, before, name)] });

  it('leave out what ran before each case, which follows where the case sits in its file', () => {
    const comparison = compareLoaded(ROOT, [side('first', []), side('second', [4])]);
    expect(comparison.only).toEqual([]);
  });

  it('keep it for readings of one case, where what ran before is what the run changed', () => {
    const one = (name: string, before: number[]) => ({ name, readings: [reading([1, 2], [], false, before), reading([1, 2], [], false, before)] });
    const comparison = compareLoaded(ROOT, [one('alone', []), one('file', [4])]);
    expect(comparison.only).toEqual([{ sides: ['file'], places: [expect.objectContaining({ path: 'entry', place: expect.objectContaining({ name: 'price' }) })], said: [] }]);
  });

  it('order no two frames\' work under one test line, where only the order their drains arrived in is known', () => {
    // removeItem ran in the main frame and price in a child frame, both under line 5.
    const comparison = compareLoaded(ROOT, [
      passed(paged([1, 4], [[0, 5, 0]], [[0, 0, 1, 1], [1, 0, 2, 2]]), paged([1, 4], [[0, 5, 0]], [[0, 0, 1, 1], [1, 0, 2, 2]])),
      threw(paged([4, 1], [[0, 5, 0]], [[0, 0, 2, 2], [1, 0, 1, 1]]), paged([4, 1], [[0, 5, 0]], [[0, 0, 2, 2], [1, 0, 1, 1]])),
    ]);

    expect(comparison.orders).toEqual([]);
    expect(comparison.unsteady.order).toBe(0);
  });

  it('order two frames\' work under two test lines, and one frame\'s work under one', () => {
    const across = compareLoaded(ROOT, [
      passed(paged([1, 4], [[0, 5, 0], [1, 6, 0]], [[0, 0, 1, 1], [1, 0, 2, 2]]), paged([1, 4], [[0, 5, 0], [1, 6, 0]], [[0, 0, 1, 1], [1, 0, 2, 2]])),
      threw(paged([4, 1], [[0, 5, 0], [1, 6, 0]], [[0, 0, 2, 2], [1, 0, 1, 1]]), paged([4, 1], [[0, 5, 0], [1, 6, 0]], [[0, 0, 2, 2], [1, 0, 1, 1]])),
    ]);
    expect(across.orders).toHaveLength(1);

    const within = compareLoaded(ROOT, [
      passed(paged([1, 4], [[0, 5, 0]], [[0, 0, 1, 1], [2, 0, 2, 2]]), paged([1, 4], [[0, 5, 0]], [[0, 0, 1, 1], [2, 0, 2, 2]])),
      threw(paged([4, 1], [[0, 5, 0]], [[0, 0, 1, 1], [2, 0, 2, 2]]), paged([4, 1], [[0, 5, 0]], [[0, 0, 1, 1], [2, 0, 2, 2]])),
    ]);
    expect(within.orders).toHaveLength(1);
  });

  it('place a frame\'s work by every visit the tape counts, those to a file left out of the comparison too', () => {
    // `format.ts` ran at two texts the record cannot name, so it is left out;
    // its visit still opens the tape, and the frames are cut after it.
    const left = (text: string, visits: number[], parts: [number, number, number, number][]): Loaded => {
      const read = paged(visits, [[0, 5, 0]], parts);
      return { ...read, story: { ...read.story, rows: [['src/cart.ts', 5], [`src/format.ts@${text}`, 2]] } };
    };
    const comparison = compareLoaded(ROOT, [
      passed(left('0a', [5, 1, 4], [[0, 0, 1, 1], [2, 0, 2, 2]]), left('0a', [5, 1, 4], [[0, 0, 1, 1], [2, 0, 2, 2]])),
      threw(left('1f', [5, 4, 1], [[0, 0, 2, 2], [2, 0, 1, 1]]), left('1f', [5, 4, 1], [[0, 0, 2, 2], [2, 0, 1, 1]])),
    ]);

    expect(comparison.leftOut).toEqual(['src/format.ts']);
    expect(comparison.orders).toEqual([]);
  });

  it('judge a file left out only by what the readings compared ran, not by what ran before a case of another', () => {
    // The second case's tape holds `cart.ts` at a text nothing names, reached
    // only before the case began, which a comparison of two cases leaves out.
    const second = (): Loaded => {
      const read = reading([1, 3], [], false, [7], 'second');
      return { ...read, story: { ...read.story, rows: [['src/cart.ts@0a', 5], ['src/format.ts', 2], ['src/cart.ts@1f', 5]] }, files: ['src/cart.ts', 'src/format.ts', 'src/cart.ts'], regions: [CART, undefined, undefined] };
    };
    const first = (): Loaded => {
      const read = reading([1, 2], [], false, [], 'first');
      return { ...read, story: { ...read.story, rows: [['src/cart.ts@0a', 5], ['src/format.ts', 2]] } };
    };
    const comparison = compareLoaded(ROOT, [{ name: 'first', readings: [first(), first()] }, { name: 'second', readings: [second(), second()] }]);

    expect(comparison.leftOut).toEqual([]);
    expect(comparison.only.flatMap((only) => only.places.map(({ path }) => path))).toEqual(['for#0/body', 'for#0/body/if#0/then']);
  });

  it('place a frame\'s work under the line a note the browser reported counts toward', () => {
    // On the threw side the browser's report came between the two frames' work,
    // after line 6 began: price ran under line 5 and removeItem under line 6.
    const plain = paged([4, 1], [[0, 5, 0], [1, 6, 0]], [[0, 0, 2, 2], [1, 0, 1, 1]]);
    const reported = paged([4, 1], [[0, 5, 0], [1, 6, 1]], [[0, 0, 2, 2], [1, 0, 1, 1]], [[1, 'first paint']]);
    const sides = (threw: Loaded) => [
      passed(paged([1, 4], [[0, 5, 0], [1, 6, 0]], [[0, 0, 1, 1], [1, 0, 2, 2]]), paged([1, 4], [[0, 5, 0], [1, 6, 0]], [[0, 0, 1, 1], [1, 0, 2, 2]])),
      { name: 'threw', readings: [threw, threw] },
    ];

    expect(compareLoaded(ROOT, sides(reported)).orders).toEqual(compareLoaded(ROOT, sides(plain)).orders);
    expect(compareLoaded(ROOT, sides(reported)).orders).toHaveLength(1);
  });
});

describe('an object a handed line reaches by a path', () => {
  const sides = (one: string, two: string) => [
    { name: 'head', readings: [reading([1], [[1, one]])] },
    { name: 'base', readings: [reading([1], [[1, two]])] },
  ];

  it.each([
    ['handed app=ref12 Hono, app.routes=ref1700 Array(2)', 'handed app=ref13 Hono, app.routes=ref1701 Array(2)'],
    ['handed args=ref8 Array(1), args[0]=ref9 Object', 'handed args=ref9 Array(1), args[0]=ref10 Object'],
  ])('is the same object kind whatever number its run gave it: %s', (one, two) => {
    expect(compareLoaded(ROOT, sides(one, two))).toMatchObject({ only: [], orders: [] });
  });

  it('still differs by its kind', () => {
    expect(compareLoaded(ROOT, sides('handed app=ref1 Hono, app.routes=ref2 Array(2)', 'handed app=ref1 Hono, app.routes=ref2 Array(3)')).only).toEqual([
      { sides: ['head'], places: [], said: ['handed app=ref Hono, app.routes=ref Array(2)'] },
      { sides: ['base'], places: [], said: ['handed app=ref Hono, app.routes=ref Array(3)'] },
    ]);
  });
});

describe('a reading that is missing part of its run', () => {
  it.each([['visits', { untaped: 3 }], ['lines said', { unnoted: 2 }], ['a page', { lost: true }]])('is counted when it lost %s', (_, lost) => {
    const whole = reading([1]);
    const cut: Loaded = { ...whole, story: { ...whole.story, ...lost } };

    expect(compareLoaded(ROOT, [passed(whole, cut), threw(whole)]).incomplete).toBe(1);
    expect(compareLoaded(ROOT, [passed(whole), threw(whole)]).incomplete).toBe(0);
  });
});
