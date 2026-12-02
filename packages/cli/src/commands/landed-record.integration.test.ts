import { landedOf } from '@variance-authority/help/tools';
import { describe, expect, it, vi } from 'vitest';
import { commit, edit, git, primary, publish } from './ask-concurrent.fixture.js';
import type { Covering } from './covering.js';
import { afterOf, regionsOf } from './landed-record.js';

/** The record's half of `ask landed`, given a covering answer and a history. */

const region = (name: string, startLine: number, endLine: number, tests: number, passengers = 0) => ({
  kind: 'function',
  name,
  startLine,
  endLine,
  tests: Array.from({ length: tests }, (_, at) => ({ file: 'a.test.ts', name: String(at) })),
  passengers: Array.from({ length: passengers }, (_, at) => ({ file: 'b.test.ts', name: String(at) })),
});

describe('regionsOf', () => {
  it('splits the regions by whether a case reached them, keeps the innermost a function holds on each side, and names a file the record holds no row of', () => {
    const answer = {
      since: 'base',
      changed: [
        { file: 'src/a.ts', recorded: true, cases: [], regions: [region('parse', 10, 30, 3), region('parse', 12, 14, 2), region('parse/map.arg0', 13, 13, 0), region('', 1, 40, 0, 9)] },
        { file: 'src/new.ts', recorded: false, cases: [], regions: [] },
      ],
    } as unknown as Covering;

    expect(regionsOf(answer)).toEqual({
      reached: [
        { file: 'src/a.ts', name: '', kind: 'function', startLine: 1, endLine: 40, cases: 9 },
        { file: 'src/a.ts', name: 'parse', kind: 'function', startLine: 12, endLine: 14, cases: 2 },
      ],
      unreached: [{ file: 'src/a.ts', name: 'parse/map.arg0', kind: 'function', startLine: 13, endLine: 13, cases: 0 }],
      unknown: ['src/new.ts'],
    });
  });
});

describe('afterOf', () => {
  it('names the window\'s commits the record\'s commit does not hold, newest first', () => {
    vi.stubEnv('GIT_AUTHOR_DATE', '2026-10-01T12:00:00Z');
    vi.stubEnv('GIT_COMMITTER_DATE', '2026-10-01T12:00:00Z');
    const root = primary();
    const day = (date: string): void => {
      vi.stubEnv('GIT_AUTHOR_DATE', `${date}T12:00:00Z`);
      vi.stubEnv('GIT_COMMITTER_DATE', `${date}T12:00:00Z`);
    };
    edit(root, 'src/a.ts', 2, 'export const line2 = 20;');
    day('2026-11-20');
    commit(root, 'recorded');
    const recorded = git(['rev-parse', 'HEAD'], root).trim();
    edit(root, 'src/a.ts', 4, 'export const line4 = 40;');
    day('2026-11-21');
    commit(root, 'after the record');
    const later = git(['rev-parse', 'HEAD'], root).trim();
    publish(root);

    const read = landedOf(root, { files: ['src/a.ts'], after: '2026-11-19' }, 'refs/remotes/origin/main');

    expect(afterOf(root, read, recorded)).toEqual({ at: recorded, after: [later] });
    expect(afterOf(root, read, later)).toEqual({ at: later, after: [] });
    expect(afterOf(root, read, undefined)).toEqual({ after: [] });
  });
});
