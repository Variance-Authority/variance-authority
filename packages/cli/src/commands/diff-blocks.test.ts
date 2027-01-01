import { describe, expect, it } from 'vitest';
import { blocksOf } from './diff-blocks.js';

const diff = (...lines: readonly string[]) => ['--- a/a.css', '+++ b/a.css', ...lines].join('\n');

describe('the changed blocks of a diff', () => {
  it.each<[string, readonly string[], readonly object[]]>([
    [
      'an edit, as the lines it removed and the lines it wrote',
      ['@@ -1,4 +1,5 @@', ' :root {', '-  --gap: 4px;', '+  --gap: 8px;', '+  --pad: 2px;', ' }', ' x'],
      [{ removed: { start: 2, end: 2 }, written: { start: 2, end: 3 } }],
    ],
    ['a removal, as the lines that left', ['@@ -3,4 +3,2 @@', ' same', '-a', '-b', ' same'], [{ removed: { start: 4, end: 5 } }]],
    ['an insertion, after the line its hunk names', ['@@ -5,0 +6,2 @@', '+a', '+b'], [{ written: { start: 6, end: 7 } }]],
    [
      'two edits of one hunk apart',
      ['@@ -1,4 +1,4 @@', '-a', '+b', ' same', ' same', '-c', '+d'],
      [
        { removed: { start: 1, end: 1 }, written: { start: 1, end: 1 } },
        { removed: { start: 4, end: 4 }, written: { start: 4, end: 4 } },
      ],
    ],
    [
      'a later hunk where the ones above moved it',
      ['@@ -1 +1,3 @@', '-a', '+b', '+c', '+d', '@@ -8 +10 @@', '-e', '+f'],
      [
        { removed: { start: 1, end: 1 }, written: { start: 1, end: 3 } },
        { removed: { start: 8, end: 8 }, written: { start: 10, end: 10 } },
      ],
    ],
    [
      'one edit whole over the line that says a file ends without a newline',
      ['@@ -3 +3,2 @@', '-last', '\\ No newline at end of file', '+last', '+more'],
      [{ removed: { start: 3, end: 3 }, written: { start: 3, end: 4 } }],
    ],
  ])('holds %s', (_, lines, blocks) => {
    expect(blocksOf(diff(...lines)).get('a.css')).toEqual(blocks);
  });
});
