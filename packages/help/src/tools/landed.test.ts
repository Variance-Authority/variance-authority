import { describe, expect, it } from 'vitest';
import { windowStart, type Landed } from './landed.js';
import { formatLanded } from './landed-format.js';

const now = new Date('2026-12-02T10:00:00Z');
const [newer, older] = ['a'.repeat(40), 'b'.repeat(40)];

const read: Landed = {
  mainline: 'refs/remotes/origin/main',
  tip: newer,
  after: '2026-11-18',
  commits: [
    { commit: newer, author: 'Dev', subject: 'again', files: ['src/a.ts'], compared: true },
    { commit: older, author: 'Dev', subject: 'first', files: ['src/a.ts'], compared: true },
  ],
  regions: [
    { file: 'src/a.ts', start: 3, end: 5, commits: [newer, older] },
    { file: 'src/a.ts', start: 9, end: 9, commits: [older] },
  ],
  cuts: [],
  shallow: false,
  area: { paths: ['src/a.ts'] },
  names: [{ name: 'parse', file: 'src/a.ts', line: 3 }],
  namesUnknown: [],
};

describe('windowStart', () => {
  it('reads two weeks when no window is said, and a span back from today', () => {
    expect(windowStart(undefined, now)).toBe('2026-11-18');
    expect(windowStart('1d', now)).toBe('2026-12-01');
    expect(windowStart('1w', now)).toBe('2026-11-25');
    expect(windowStart('1m', now)).toBe('2026-11-02');
    expect(windowStart('2026-11-01', now)).toBe('2026-11-01');
  });

  it('refuses a window it cannot read', () => {
    expect(() => windowStart('3y', now)).toThrow('`--after` takes a date');
  });
});

describe('formatLanded', () => {
  it('says the record is a projection, which regions a case reached, which none did, and what landed after it', () => {
    const out = formatLanded(read, [
      {
        suite: 'unit',
        at: older,
        reached: [{ file: 'src/a.ts', name: 'parse', kind: 'function', startLine: 3, endLine: 5, cases: 2 }],
        unreached: [{ file: 'src/a.ts', name: '', kind: 'module', startLine: 9, endLine: 9, cases: 0 }],
        unknown: [],
        after: [newer],
      },
      { suite: 'browser', unavailable: 'nothing is recorded.' },
    ]);

    expect(out).toContain('Record of unit at bbbbbbbbbb, a projection:');
    expect(out).toContain('  src/a.ts:3-5 parse, 2 cases');
    expect(out).toContain('reached by no case, 1:\n  src/a.ts:9-9 the module\'s own lines');
    expect(out).toContain('1 commit landed after the record, so no case ran their lines: aaaaaaaaaa.');
    expect(out).toContain('Record of browser: unavailable, nothing is recorded.');
  });

  it('names the regions changed more than once, and the exported names, and gives no verdict', () => {
    const out = formatLanded(read);

    expect(out.split('\n')[0]).toBe('src/a.ts: 2 commits landed since 2026-11-18 on refs/remotes/origin/main at aaaaaaaaaa, read by first parents; complete.');
    expect(out).toContain('Changed more than once, 1 region:\n  src/a.ts:3-5 by 2: aaaaaaaaaa, bbbbbbbbbb');
    expect(out).toContain('Changed once: 1 region.');
    expect(out).toContain('  parse src/a.ts:3');
    expect(out).toContain('Record: not joined here;');
    expect(out.split('\n').at(-1)).toBe('Next: `variance covering --file src/a.ts --line 3-5`');
  });

  it('says partial, and why, when a file was moved in the window', () => {
    const out = formatLanded({ ...read, cuts: [{ file: 'src/a.ts', from: 'src/old.ts', commit: older }] });

    expect(out.split('\n').slice(0, 2)).toEqual([
      'src/a.ts: 2 commits landed since 2026-11-18 on refs/remotes/origin/main at aaaaaaaaaa, read by first parents; partial.',
      '  src/a.ts was moved from src/old.ts in bbbbbbbbbb, and its history before that is not read.',
    ]);
  });
});
