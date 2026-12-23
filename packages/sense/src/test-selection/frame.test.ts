import { describe, expect, it } from 'vitest';
import { digestString } from '../digest.js';
import type { TestCoverageView } from './format-view.js';
import { arrivedFrame, frameOf } from './frame.js';
import { hunksOf } from './patch.js';

const coverage = { commit: 'recorded' } as TestCoverageView;
const unheld = (): string | undefined => undefined;

describe('arrivedFrame', () => {
  it('reads a file the diff adds by its hunks alone', () => {
    const hunks = hunksOf(
      ['diff --git a/src/new.js b/src/new.js', '--- /dev/null', '+++ b/src/new.js', '@@ -0,0 +1,2 @@', '+export const a = 1;', '+export const b = 2;', ''].join('\n'),
    ).get('src/new.js');

    expect(arrivedFrame(coverage, ['src/new.js'], hunks, unheld)).toEqual({
      name: 'src/new.js',
      text: 'export const a = 1;\nexport const b = 2;\n',
    });
  });

  it('gives no text for a file the diff edits when the commit gives none, though its one hunk inserts at the top', () => {
    const hunks = hunksOf(
      ['diff --git a/src/old.js b/src/old.js', '--- a/src/old.js', '+++ b/src/old.js', '@@ -0,0 +1 @@', '+import { a } from "./new.js";', ''].join('\n'),
    ).get('src/old.js');

    expect(arrivedFrame(coverage, ['src/old.js'], hunks, unheld)).toBeUndefined();
  });

  it('gives no text when the caller hands no way to read the commit', () => {
    expect(arrivedFrame(coverage, ['src/old.js'], undefined, undefined)).toBeUndefined();
  });
});

describe('frameOf', () => {
  it("fails with git's reason when git refuses the commit, since the diff it would place is written against that commit", () => {
    const refused = (): string | undefined => {
      throw new Error('the commit is not here');
    };

    expect(() => frameOf(coverage, ['src/a.js'], new Map([['src/a.js', [0]]]), refused, () => 'kept')).toThrow('the commit is not here');
  });

  it('takes no text the reader of kept texts hands over that is not the one the rows were cut from', () => {
    const column = { at: () => 0 };
    const cut = { commit: 'recorded', moduleSource: column, string: () => digestString('ran') } as unknown as TestCoverageView;
    const read = (text: string) => frameOf(cut, ['src/a.js'], new Map([['src/a.js', [0]]]), () => 'committed', () => text);

    expect(read('ran')).toEqual({ name: 'src/a.js', text: 'ran', kept: true });
    expect(read('another')).toBe('stale');
  });
});
