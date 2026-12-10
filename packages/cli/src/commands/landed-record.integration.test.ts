import { landedOf } from '@variance-authority/help/tools';
import { describe, expect, it, vi } from 'vitest';
import { commit, edit, git, lines, primary, publish, write } from './ask-concurrent.fixture.js';
import { changeSince } from './covering-since.js';
import type { Covering } from './covering.js';
import { coveringAnswer } from './covering-suites.js';
import { afterOf, landedRecords, listedOf, regionsOf } from './landed-record.js';

vi.mock('./covering-suites.js', () => ({ coveringAnswer: vi.fn(() => Promise.resolve({ since: 'base', changed: [] })) }));

/** The record's half of `ask landed`, given a covering answer and a history. */

const region = (name: string, startLine: number, endLine: number, tests: number, passengers = 0, kind = 'function', stopped?: readonly unknown[]) => ({
  kind,
  ...(stopped === undefined ? {} : { stopped }),
  name,
  startLine,
  endLine,
  tests: Array.from({ length: tests }, (_, at) => ({ file: 'a.test.ts', name: String(at) })),
  passengers: Array.from({ length: passengers }, (_, at) => ({ file: 'b.test.ts', name: String(at) })),
});

describe('listedOf', () => {
  it('lists each region the window\'s commits wrote as the new side of one hunk, so covering carries it as a diff\'s', () => {
    const listed = listedOf({ regions: [{ file: 'src/a.ts', start: 3, end: 5, commits: ['x'] }, { file: 'src/a.ts', start: 9, end: 9, commits: ['y'] }] });

    expect(listed.lines).toEqual(new Map([['src/a.ts', [{ start: 3, end: 5 }, { start: 9, end: 9 }]]]));
    expect(listed.hunks).toEqual(new Map([['src/a.ts', [{ oldStart: 3, oldCount: 3, newStart: 3, newCount: 3 }, { oldStart: 9, oldCount: 1, newStart: 9, newCount: 1 }]]]));
  });
});

describe('regionsOf', () => {
  it('reads each region\'s reach as covering does, keeps the outermost of one reach, and names a file the record holds no row of', () => {
    const answer = {
      since: 'base',
      changed: [
        {
          file: 'src/a.ts',
          recorded: true,
          cases: [],
          regions: [region('', 1, 40, 0, 9, 'module'), region('parse', 10, 30, 3), region('parse', 12, 14, 2), region('parse/map.arg0', 13, 13, 0), region('idle', 32, 36, 0), region('walked', 38, 39, 0, 0, 'function', [])],
        },
        { file: 'src/b.ts', recorded: true, cases: [], regions: [region('', 1, 20, 0, 4, 'module')] },
        { file: 'src/new.ts', recorded: false, cases: [], regions: [] },
      ],
    } as unknown as Covering;

    const read = regionsOf(answer);

    expect(read.reached).toEqual([{ file: 'src/a.ts', name: 'parse', kind: 'function', startLine: 10, endLine: 30, cases: 3, named: ['0 (a.test.ts)', '1 (a.test.ts)'] }]);
    expect(read.unsure).toEqual([
      { file: 'src/a.ts', name: 'parse/map.arg0', kind: 'function', startLine: 13, endLine: 13, cases: 0, reach: 'unknown' },
      { file: 'src/a.ts', name: 'idle', kind: 'function', startLine: 32, endLine: 36, cases: 0, reach: 'unknown' },
      { file: 'src/b.ts', name: '', kind: 'module', startLine: 1, endLine: 20, cases: 4, reach: 'loaded' },
    ]);
    expect(read.unreached).toEqual([{ file: 'src/a.ts', name: 'walked', kind: 'function', startLine: 38, endLine: 39, cases: 0 }]);
    expect(read.unknown).toEqual(['src/new.ts']);
  });
});

describe('regionsOf, a file whose functions and top level both changed', () => {
  it('keeps the top level\'s row when a changed line lies outside every changed function, in the record\'s numbers', () => {
    const answer = {
      since: 'base',
      changed: [
        { file: 'src/a.ts', recorded: true, cases: [], regions: [region('', 1, 40, 0, 4, 'module'), region('parse', 10, 30, 3)] },
        { file: 'src/b.ts', recorded: true, cases: [], regions: [region('', 1, 40, 0, 4, 'module'), region('parse', 10, 30, 3)] },
      ],
    } as unknown as Covering;
    const lines = new Map([['src/a.ts', [{ start: 2, end: 2 }, { start: 12, end: 12 }]], ['src/b.ts', [{ start: 12, end: 14 }]]]);

    const read = regionsOf(answer, lines);

    expect(read.reached.map(({ file, name }) => `${file} ${name}`)).toEqual(['src/a.ts parse', 'src/b.ts parse']);
    expect(read.unsure).toEqual([{ file: 'src/a.ts', name: '', kind: 'module', startLine: 1, endLine: 40, cases: 4, reach: 'loaded' }]);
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
    expect(afterOf(root, read, undefined)).toEqual({});
    expect(afterOf(root, read, 'f'.repeat(40))).toEqual({ at: 'f'.repeat(40) });
  });
});

describe('landedRecords', () => {
  it('asks the record about the landed lines inside the asked ones alone, not a branch commit nor an edit not committed', async () => {
    vi.stubEnv('GIT_AUTHOR_DATE', '2026-10-01T12:00:00Z');
    vi.stubEnv('GIT_COMMITTER_DATE', '2026-10-01T12:00:00Z');
    const root = primary();
    vi.stubEnv('GIT_AUTHOR_DATE', '2026-11-20T12:00:00Z');
    vi.stubEnv('GIT_COMMITTER_DATE', '2026-11-20T12:00:00Z');
    edit(root, 'src/a.ts', 2, 'export const line2 = 20;');
    edit(root, 'src/a.ts', 3, 'export const line3 = 30;');
    edit(root, 'src/a.ts', 8, 'export const line8 = 80;');
    commit(root, 'landed');
    publish(root);
    edit(root, 'src/a.ts', 5, 'export const line5 = 50;');
    commit(root, 'on the branch');
    edit(root, 'src/a.ts', 6, 'export const line6 = 60;');

    const read = landedOf(root, { files: ['src/a.ts:3-9'], after: '2026-11-19' }, 'refs/remotes/origin/main');
    await landedRecords(root, read);

    // In the base's numbers, where the landed hunk that wrote line 3 also wrote line 2, and is read at its own grain.
    const asked = vi.mocked(coveringAnswer).mock.calls[0]![0];
    expect('listed' in asked ? asked.listed.lines : undefined).toEqual(new Map([['src/a.ts', [{ start: 2, end: 2 }, { start: 3, end: 3 }, { start: 8, end: 8 }]]]));
  });

  it('hands covering the landed lines in the numbers of the window\'s base, so a record written there reads the function the window changed', async () => {
    vi.stubEnv('GIT_AUTHOR_DATE', '2026-10-01T12:00:00Z');
    vi.stubEnv('GIT_COMMITTER_DATE', '2026-10-01T12:00:00Z');
    const root = primary();
    const base = git(['rev-parse', 'HEAD'], root).trim();
    vi.stubEnv('GIT_AUTHOR_DATE', '2026-11-20T12:00:00Z');
    vi.stubEnv('GIT_COMMITTER_DATE', '2026-11-20T12:00:00Z');
    // Three lines above everything, and line 8 of the base rewritten: it is line 11 now.
    write(root, 'src/a.ts', lines(3, 100) + lines(20).replace('export const line8 = 8;', 'export const line8 = 80;'));
    commit(root, 'landed');
    publish(root);

    const read = landedOf(root, { files: ['src/a.ts'], after: '2026-11-19' }, 'refs/remotes/origin/main');
    await landedRecords(root, read);

    const asked = vi.mocked(coveringAnswer).mock.calls.at(-1)![0];
    const listed = 'listed' in asked ? asked.listed! : undefined;
    expect(listed?.base).toBe(base);
    const atBase = await changeSince(listed!, base, root, base);
    expect(atBase.get('src/a.ts')?.map(({ start, end }) => [start, end])).toEqual([[1, 1], [8, 8]]);
  });
});
