import { describe, expect, it } from 'vitest';
import { caseMotion } from './case-motion.js';
import type { Hunk } from './placed.js';
import type { ExecutionBlock, ExecutionIndex } from './reverse.js';

function block(name: string, startLine: number, tests: readonly number[], kind = 'function'): ExecutionBlock {
  return {
    kind, name, path: 'entry', startLine, endLine: startLine + 3, source: true,
    crossings: tests.map((test) => ({ test, distance: 0 })),
  };
}

function index(blocks: readonly ExecutionBlock[]): ExecutionIndex {
  return {
    tests: [{ id: 'a.test.ts > one', file: 'a.test.ts', name: 'one', stopped: false }],
    modules: [{ file: 'src/total.ts', blocks }],
  };
}

describe('whether the change edited the function a moved region sits in', () => {
  /** `Cart/add` on lines 1-4 and `Cart/removeItem` on 6-9, each run by one case at the base and by none now. */
  const at = (first: number, second: number, tests: readonly number[], extra: readonly ExecutionBlock[] = []) =>
    index([block('Cart/add', first, tests), block('Cart/removeItem', second, tests), ...extra]);
  const edits = (base: ExecutionIndex, now: ExecutionIndex, hunks: readonly Hunk[]) =>
    caseMotion(base, now, { diff: new Map(hunks.length === 0 ? [] : [['src/total.ts', hunks]]) })
      .regions.map((region) => [region.kind, region.name, region.edited]);

  it.each<[string, readonly Hunk[], number, readonly [boolean, boolean]]>([
    ['nothing in the file', [], 6, [false, false]],
    ['one line of the first method', [{ oldStart: 2, oldCount: 1, newStart: 2, newCount: 1 }], 6, [true, false]],
    ['lines added between the two', [{ oldStart: 4, oldCount: 0, newStart: 5, newCount: 2 }], 8, [false, false]],
  ])('marks only the method the change edited, for an edit of %s', (_edit, hunks, second, [add, removeItem]) => {
    expect(edits(at(1, 6, [0]), at(1, second, []), hunks)).toEqual([
      ['function', 'Cart/add', add],
      ['function', 'Cart/removeItem', removeItem],
    ]);
  });

  it.each<[string, readonly Hunk[]]>([
    ['alone', [{ oldStart: 4, oldCount: 1, newStart: 3, newCount: 0 }]],
    ['with the line after it rewritten', [{ oldStart: 4, oldCount: 2, newStart: 4, newCount: 1 }]],
  ])('marks a function whose last line the change removed, %s', (_edit, hunks) => {
    const now = index([{ ...block('Cart/add', 1, []), endLine: 3 }]);

    expect(edits(index([block('Cart/add', 1, [0])]), now, hunks)).toEqual([['function', 'Cart/add', true]]);
  });

  it('marks only the inner of two nested functions when the edit is inside it, and only the outer when it is not', () => {
    const nested = (tests: readonly number[]) =>
      index([{ ...block('total', 1, tests), endLine: 9 }, { ...block('total/sum', 3, tests), endLine: 5 }]);
    const one = (line: number) => [{ oldStart: line, oldCount: 1, newStart: line, newCount: 1 }];

    expect(edits(nested([0]), nested([]), one(4))).toEqual([['function', 'total', false], ['function', 'total/sum', true]]);
    expect(edits(nested([0]), nested([]), one(8))).toEqual([['function', 'total', true], ['function', 'total/sum', false]]);
  });

  it.each<[string, number, number, number, readonly (boolean | undefined)[]]>([
    ['the first line of a callback', 3, 5, 3, [undefined, true]],
    ['the last line of a callback', 3, 5, 5, [undefined, true]],
    ['a callback of one line', 3, 3, 3, [undefined, true]],
    ['a line inside a callback', 3, 5, 4, [false, true]],
  ])('does not say whether the function around it was edited, when the only changed line is %s', (_edit, start, end, line, expected) => {
    const nested = (tests: readonly number[]) =>
      index([{ ...block('total', 1, tests), endLine: 9 }, { ...block('total/map.arg0', start, tests), endLine: end }]);
    const { regions } = caseMotion(nested([0]), nested([]), { diff: new Map([['src/total.ts', [{ oldStart: line, oldCount: 1, newStart: line, newCount: 1 }]]]) });

    expect(regions.map((region) => region.edited)).toEqual(expected);
    expect(regions.map((region) => 'edited' in region)).toEqual(expected.map((edited) => edited !== undefined));
  });

  it('marks a branch by its whole function, and the top level by the lines no function holds', () => {
    const around = (tests: readonly number[]) => [
      { ...block('', 1, tests, 'module'), endLine: 20 },
      { ...block('Cart/add', 3, tests, 'branch'), path: 'entry/if', endLine: 3 },
    ];
    const base = at(1, 6, [0], around([0]));
    const now = at(1, 6, [], around([]));
    const one = (line: number) => [{ oldStart: line, oldCount: 1, newStart: line, newCount: 1 }];

    expect(edits(base, now, one(2)).filter(([, , edited]) => edited)).toEqual([['function', 'Cart/add', true], ['branch', 'Cart/add', true]]);
    expect(edits(base, now, one(12)).filter(([, , edited]) => edited)).toEqual([['module', '', true]]);
  });

  it('marks the branches of both callbacks of one name when the change edited both', () => {
    const two = (tests: readonly number[]) => index([4, 14].flatMap((line) => [
      { ...block('run/map.arg0', line, tests), endLine: line + 4 },
      { ...block('run/map.arg0', line + 3, tests, 'branch'), path: 'entry/if', endLine: line + 3 },
    ]));
    const hunks = [5, 15].map((line) => ({ oldStart: line, oldCount: 1, newStart: line, newCount: 1 }));

    expect(edits(two([0]), two([]), hunks).map(([kind, , edited]) => [kind, edited])).toEqual([
      ['function', true], ['branch', true], ['function', true], ['branch', true],
    ]);
  });

  it('marks a branch outside every function by the top level it sits in', () => {
    const topLevel = (tests: readonly number[]) => index([
      { ...block('', 1, tests, 'module'), endLine: 20 },
      { ...block('', 10, tests, 'branch'), path: 'entry/if', endLine: 12 },
      block('add', 3, tests),
    ]);
    const one = (line: number) => [{ oldStart: line, oldCount: 1, newStart: line, newCount: 1 }];

    expect(edits(topLevel([0]), topLevel([]), one(18))).toEqual([['module', '', true], ['function', 'add', false], ['branch', '', true]]);
    expect(edits(topLevel([0]), topLevel([]), one(4))).toEqual([['module', '', false], ['function', 'add', true], ['branch', '', false]]);
  });
});
