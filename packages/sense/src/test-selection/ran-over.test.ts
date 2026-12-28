import { describe, expect, it } from 'vitest';
import { withRanOver } from './ran-over.js';
import type { FileReading } from './reading.js';

describe('the readings of a selection with a ran-over file', () => {
  it('keep the ran-over file in the place its reader gave it', () => {
    const readings = withRanOver(
      [
        { file: 'test/a.test.ts', verdict: 'bodies', names: [] },
        { file: 'test/b.test.ts', verdict: 'bodies', names: [] },
      ],
      new Set(['test/a.test.ts']),
    );

    expect(readings.map((reading) => [reading.file, reading.verdict])).toEqual([['test/a.test.ts', 'none'], ['test/b.test.ts', 'bodies']]);
  });

  it('name a ran-over file nothing read after the rest, and leave the rest as their reader wrote them', () => {
    const read: FileReading[] = [
      { file: 'src/a.ts', verdict: 'values', names: ['a'], unseen: ['test/a.test.ts'] },
      { file: 'src/b.ts', verdict: 'load', names: [], effects: ['src/c.ts'] },
      { file: 'src/d.css', unread: 'language' },
    ];

    expect(withRanOver(read, new Set(['test/z.test.ts', 'test/b.test.ts']))).toStrictEqual([
      ...read,
      { file: 'test/z.test.ts', verdict: 'none', names: [], kept: true },
      { file: 'test/b.test.ts', verdict: 'none', names: [], kept: true },
    ]);
  });
});
