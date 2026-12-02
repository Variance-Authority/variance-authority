import { describe, expect, it } from 'vitest';
import type { Landed } from './landed.js';
import { formatLanded } from './landed-format.js';
import { windowStart } from './window.js';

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
  unheld: [],
  unpaired: [],
  removals: [],
  unplaced: [],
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

  it('reads a month back from a day its target month lacks as that month\'s last day', () => {
    expect(windowStart('1m', new Date('2026-03-31T12:00:00Z'))).toBe('2026-02-28');
    expect(windowStart('1m', new Date('2028-03-31T12:00:00Z'))).toBe('2028-02-29');
    expect(windowStart('1m', new Date('2026-12-31T12:00:00Z'))).toBe('2026-11-30');
    expect(windowStart('13m', new Date('2026-03-31T12:00:00Z'))).toBe('2025-02-28');
  });

  it('refuses a window it cannot read, and a span of none', () => {
    expect(() => windowStart('3y', now)).toThrow('`--after` takes a date');
    expect(() => windowStart('0d', now)).toThrow('`--after` takes a date');
  });
});

describe('formatLanded', () => {
  it('says the record is a projection, which regions a case reached, which none did, which it cannot say, and which lines landed after it', () => {
    const out = formatLanded(read, [
      {
        suite: 'unit',
        at: older,
        reached: [{ file: 'src/a.ts', name: 'parse', kind: 'function', startLine: 3, endLine: 5, cases: 3, named: ['parses a date (a.test.ts)', 'parses a span (a.test.ts)'] }],
        unreached: [{ file: 'src/a.ts', name: '', kind: 'module', startLine: 9, endLine: 9, cases: 0 }],
        unsure: [{ file: 'src/a.ts', name: 'load', kind: 'function', startLine: 12, endLine: 14, cases: 0, reach: 'loaded' }],
        unknown: [],
        after: [newer],
      },
      { suite: 'e2e', at: older, reached: [], unreached: [], unsure: [], unknown: ['src/a.ts'] },
      { suite: 'browser', unavailable: 'nothing is recorded.' },
    ]);

    expect(out).toContain('Record of unit at bbbbbbbbbb, a projection:');
    expect(out).toContain('  src/a.ts:3-5 parse, 3 cases:\n    parses a date (a.test.ts)\n    parses a span (a.test.ts)\n    and 1 more');
    expect(out).toContain('reached by no case, 1:\n  src/a.ts:9 the module\'s own lines');
    expect(out).toContain('not known to be reached, 1:\n  src/a.ts:12-14 load, loaded');
    expect(out).toContain('  written in commits the record\'s commit does not hold, 1 region:\n  src/a.ts:3-5 by aaaaaaaaaa');
    expect(out).not.toContain('no case of it ran');
    expect(out).toContain('Record of e2e at bbbbbbbbbb, a projection:');
    expect(out).toContain('  which of the window\'s commits the record\'s commit holds is not known: git could not read it here.');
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

  it('says partial, and why, when the checkout does not hold a commit of the window', () => {
    const out = formatLanded({ ...read, unheld: [newer] });

    expect(out.split('\n').slice(0, 2)).toEqual([
      'src/a.ts: 2 commits landed since 2026-11-18 on refs/remotes/origin/main at aaaaaaaaaa, read by first parents; partial.',
      '  this checkout does not hold aaaaaaaaaa, so the lines it wrote may be numbered wrongly here, or missed; check out the mainline to read them.',
    ]);
  });

  it('says partial, and why, when a later commit rewrote a commit\'s lines unevenly', () => {
    const out = formatLanded({ ...read, unpaired: [{ file: 'src/a.ts', commit: older }] });

    expect(out.split('\n').slice(0, 2)).toEqual([
      'src/a.ts: 2 commits landed since 2026-11-18 on refs/remotes/origin/main at aaaaaaaaaa, read by first parents; partial.',
      '  a later commit rewrote lines bbbbbbbbbb wrote in src/a.ts and added or removed lines beside them, so which line it replaced is not known.',
    ]);
  });

  it('says partial, and why, when lines a commit removed cannot be placed against the asked ones', () => {
    const out = formatLanded({ ...read, unplaced: [{ file: 'src/a.ts', commit: older }] });

    expect(out.split('\n').slice(0, 2)).toEqual([
      'src/a.ts: 2 commits landed since 2026-11-18 on refs/remotes/origin/main at aaaaaaaaaa, read by first parents; partial.',
      '  a later commit changed the lines around those bbbbbbbbbb removed from src/a.ts, so whether they were among the asked lines is not known, and bbbbbbbbbb is listed.',
    ]);
  });

  it('says partial, and why, when a file was moved in the window', () => {
    const out = formatLanded({ ...read, cuts: [{ file: 'src/a.ts', from: 'src/old.ts', commit: older }] });

    expect(out.split('\n').slice(0, 2)).toEqual([
      'src/a.ts: 2 commits landed since 2026-11-18 on refs/remotes/origin/main at aaaaaaaaaa, read by first parents; partial.',
      '  src/a.ts was moved from src/old.ts in bbbbbbbbbb, and its history before that is not read.',
    ]);
  });
});
