import { describe, expect, it } from 'vitest';
import { wholeEntry } from './diff-files.js';
import { changedLines } from './diff-lines.js';
import { hunksOf } from './patch.js';
import { rebasedChange, textChanges } from './text-diff.js';

const BINARY = 'one\0\ntwo\n';
const TREE = 'one\nTWO\n';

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

  it('is not read as no change at the snapshot\'s own commit either', () => {
    expect(rebasedChange('a.ts', BINARY, TREE, [])).toBeUndefined();
    expect(rebasedChange('a.ts', TREE, TREE, [])).toEqual({ ranges: [], hunks: [] });
  });

  it.each(['a\tb.ts', 'a\nb.ts', 'a"b.ts', 'a\\b.ts', 'é\t.ts', 'a😀\tb.ts', 'a b.ts'])('names %j as the readers of a diff read it', (file) => {
    const [change] = textChanges([{ file, ran: 'one\ntwo\n', tree: TREE }]);

    expect([...changedLines(change!).keys()]).toEqual([file]);
    expect([...hunksOf(change!).keys()]).toEqual([file]);
    expect([...changedLines(wholeEntry(file)).keys()]).toEqual([file]);
    expect(rebasedChange(file, 'one\ntwo\n', TREE, [])!.ranges).toHaveLength(1);
  });
});
