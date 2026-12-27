import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { wholeEntry } from './diff-files.js';
import { changedLines } from './diff-lines.js';
import { hunksOf } from './patch.js';
import { diffTextPairs, diffTexts, rebasedChange, textChanges } from './text-diff.js';

const BINARY = 'one\0\ntwo\n';
const TREE = 'one\nTWO\n';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the change from a text a run read to the text the tree holds', () => {
  it('is nothing for the same text, and absent where git writes no hunks for two that differ', () => {
    const [same, moved, binary] = textChanges([
      { file: 'a.ts', ran: TREE, tree: TREE },
      { file: 'a.ts', ran: 'one\ntwo\n', tree: TREE },
      { file: 'a.ts', ran: BINARY, tree: TREE },
    ]);

    expect(same).toBe('');
    expect(moved).toContain('--- a/a.ts\n+++ b/a.ts\n@@ ');
    expect(moved).toContain('-two\n+TWO');
    expect(binary).toBeUndefined();
  });

  it.each([
    ['diff.noprefix', 'true'],
    ['diff.mnemonicPrefix', 'true'],
    ['diff.srcPrefix', 'x/'],
    ['diff.dstPrefix', 'y/'],
    ['diff.interHunkContext', '10'],
    ['diff.orderFile', '/no/such/file'],
  ])('is the two lines edited, and none between them, when the operator set `%s`', (key, value) => {
    vi.stubEnv('GIT_CONFIG_COUNT', '1');
    vi.stubEnv('GIT_CONFIG_KEY_0', key);
    vi.stubEnv('GIT_CONFIG_VALUE_0', value);
    const lines = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
    const text = (edited: readonly string[]) => lines.map((line) => `${line}${edited.includes(line) ? ' edited' : ''}\n`).join('');

    const [change] = textChanges([{ file: 'a.ts', ran: text([]), tree: text(['2', '8']) }]);

    expect(change!.split('\n').filter((line) => line.startsWith('@@ '))).toEqual(['@@ -2 +2 @@', '@@ -8 +8 @@']);
  });

  it('tells two texts git wrote no line for from two that are equal, among the pairs asked at once', () => {
    expect(diffTextPairs([[TREE, TREE], [BINARY, TREE]])).toEqual(['', null]);
  });

  it('is not read as no change at the snapshot\'s own commit either', () => {
    expect(rebasedChange('a.ts', BINARY, TREE, [])).toBeUndefined();
    expect(rebasedChange('a.ts', TREE, TREE, [])).toEqual({ ranges: [], hunks: [] });
  });

  it('is absent, never no change, when the texts could not be compared at all', () => {
    vi.stubEnv('TMPDIR', resolve(import.meta.dirname, 'no-such-directory'));

    expect(() => diffTexts('one\n', TREE)).toThrow('no scratch directory');
    expect(textChanges([
      { file: 'a.ts', ran: 'one\n', tree: TREE },
      { file: 'b.ts', ran: TREE, tree: TREE },
    ])).toEqual([undefined, '']);
  });

  it.each(['a\tb.ts', 'a\nb.ts', 'a"b.ts', 'a\\b.ts', 'é\t.ts', 'a😀\tb.ts', 'a b.ts'])('names %j as the readers of a diff read it', (file) => {
    const [change] = textChanges([{ file, ran: 'one\ntwo\n', tree: TREE }]);

    expect([...changedLines(change!).keys()]).toEqual([file]);
    expect([...hunksOf(change!).keys()]).toEqual([file]);
    expect([...changedLines(wholeEntry(file)).keys()]).toEqual([file]);
    expect(rebasedChange(file, 'one\ntwo\n', TREE, [])!.ranges).toHaveLength(1);
  });
});
